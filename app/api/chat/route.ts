import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  validateUIMessages,
} from "ai"

import { siliconflow } from "@/lib/siliconflow"
import { DEFAULT_MODEL, isModelAllowed, isThinkingMode } from "@/lib/models"
import { readWorkspaceFile } from "@/lib/workspace-fs"
import { getTools, type ChatUIMessage } from "@/tools"

export const maxDuration = 120

const MAX_OUTPUT_TOKENS = 16384

// This endpoint is public and spends your AI Gateway credits on every request.
// Before exposing it to real traffic, add a rate limit (e.g. Vercel Firewall /
// WAF or @upstash/ratelimit), authentication, and an AI Gateway spend limit.
// See the README "Security" section.
export async function POST(req: Request) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const model = (body as { model?: unknown })?.model
  const modelId = typeof model === "string" ? model : DEFAULT_MODEL

  if (!isModelAllowed(modelId)) {
    return Response.json(
      { error: `Model ${modelId} is not available.` },
      { status: 400 }
    )
  }

  const requireEditApproval =
    (body as { requireEditApproval?: unknown })?.requireEditApproval === true
  const planMode = (body as { planMode?: unknown })?.planMode === true

  const tools = getTools(modelId, { requireEditApproval, planMode })

  // Validate the shape of every message and tool part before trusting it.
  let messages: ChatUIMessage[]
  try {
    const validated = await validateUIMessages<ChatUIMessage>({
      messages: (body as { messages?: unknown })?.messages,
      tools: tools as Parameters<typeof validateUIMessages>[0]["tools"],
    })
    messages = validated
  } catch {
    return Response.json({ error: "Invalid messages." }, { status: 400 })
  }

  const rawContextFiles = (body as { contextFiles?: unknown })?.contextFiles
  const contextFiles = Array.isArray(rawContextFiles)
    ? rawContextFiles
        .filter((item): item is string => typeof item === "string")
        .slice(0, 5)
    : []

  const rawUploadedFiles = (body as { uploadedFiles?: unknown })?.uploadedFiles
  const uploadedFiles = Array.isArray(rawUploadedFiles)
    ? rawUploadedFiles
        .filter(
          (item): item is { name: string; content: string } =>
            typeof item === "object" &&
            item !== null &&
            typeof (item as { name?: unknown }).name === "string" &&
            typeof (item as { content?: unknown }).content === "string"
        )
        .slice(0, 5)
    : []

  let contextSection = ""
  const snippets: string[] = []
  if (contextFiles.length > 0) {
    for (const filePath of contextFiles) {
      try {
        const file = await readWorkspaceFile(filePath)
        const content =
          file.content.length > 64_000
            ? `${file.content.slice(0, 64_000)}\n...(truncated)`
            : file.content
        snippets.push(
          `### ${file.path} (in workspace/)\n\`\`\`\n${content}\n\`\`\``
        )
      } catch {
        // Ignore missing or invalid referenced files so chat still succeeds.
      }
    }
  }
  for (const file of uploadedFiles) {
    const content =
      file.content.length > 64_000
        ? `${file.content.slice(0, 64_000)}\n...(truncated)`
        : file.content
    snippets.push(`### ${file.name} (uploaded attachment)\n\`\`\`\n${content}\n\`\`\``)
  }
  if (snippets.length > 0) {
    contextSection = `\n\nThe user attached the following files for context:\n\n${snippets.join("\n\n")}`
  }

  const rawTemp = (body as { temperature?: unknown })?.temperature
  const temperature =
    typeof rawTemp === "number" && Number.isFinite(rawTemp)
      ? Math.min(1.5, Math.max(0, rawTemp))
      : undefined

  const rawExtraPrompt = (body as { extraSystemPrompt?: unknown })
    ?.extraSystemPrompt
  const extraPromptSection =
    typeof rawExtraPrompt === "string" && rawExtraPrompt.trim()
      ? `\n\nUser role & custom instructions:\n${rawExtraPrompt.trim().slice(0, 4000)}`
      : ""

  const rawThinkingMode = (body as { thinkingMode?: unknown })?.thinkingMode
  const thinkingMode = isThinkingMode(rawThinkingMode)
    ? rawThinkingMode
    : "auto"

  const planModeSection = planMode
    ? "\n\nPLAN MODE IS ACTIVE: You only have read-only access right now (list_files, read_file, ask_user). Do NOT attempt to write, edit, delete files, or run commands. Inspect relevant files if needed and present a clear, actionable step-by-step plan for the user to review."
    : ""

  const result = streamText({
    model: siliconflow.chat(modelId, thinkingMode),
    system:
      "You are an AI workbench assistant. You have access to a local workspace/ folder via list_files, read_file, edit_file, write_file, delete_file, and run_command. Pass paths relative to workspace/ (e.g. \"todo.html\", not \"workspace/todo.html\"). When modifying an existing file, ALWAYS prefer edit_file (search-and-replace) over write_file so edits are fast and never truncated; use write_file only when creating new files or replacing small files completely. Note that delete_file and run_command will ask the user for approval before running; if the user rejects an action, respect their decision and do not retry the same action without asking. Always reply in the user's language." +
      planModeSection +
      extraPromptSection +
      contextSection,
    messages: await convertToModelMessages(messages),
    tools,
    ...(temperature !== undefined ? { temperature } : {}),
    stopWhen: isStepCount(8),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    abortSignal: req.signal,
  })

  // A reply after ask_user continues the last message, so count its parts.
  const lastMessage = messages.at(-1)
  let reasoningCount =
    lastMessage?.role === "assistant"
      ? lastMessage.parts.filter((part) => part.type === "reasoning").length
      : 0
  const reasoningStarts = new Map<string, { index: number; time: number }>()
  let hasStepUsage = false

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      sendSources: true,
      // The AI SDK does not time reasoning, so time each block here, and report token usage.
      messageMetadata: ({ part }) => {
        if (part.type === "reasoning-start") {
          reasoningStarts.set(part.id, {
            index: reasoningCount++,
            time: Date.now(),
          })
          return undefined
        }

        if (part.type === "reasoning-end") {
          const start = reasoningStarts.get(part.id)
          if (!start) return undefined
          return {
            reasoningDurations: { [start.index]: Date.now() - start.time },
          }
        }

        if (part.type === "finish-step" && part.usage) {
          const input = part.usage.inputTokens ?? 0
          const output = part.usage.outputTokens ?? 0
          const reasoning = part.usage.outputTokenDetails?.reasoningTokens ?? 0
          const total = part.usage.totalTokens ?? input + output
          if (total > 0 || input > 0 || output > 0) {
            hasStepUsage = true
            return {
              usage: { input, output, reasoning, total },
            }
          }
        }

        if (part.type === "finish" && !hasStepUsage && part.totalUsage) {
          const input = part.totalUsage.inputTokens ?? 0
          const output = part.totalUsage.outputTokens ?? 0
          const reasoning =
            part.totalUsage.outputTokenDetails?.reasoningTokens ?? 0
          const total = part.totalUsage.totalTokens ?? input + output
          if (total > 0 || input > 0 || output > 0) {
            return {
              usage: { input, output, reasoning, total },
            }
          }
        }

        return undefined
      },
      onError: (err) => {
        console.error("[chat stream error]", err)
        return err instanceof Error && err.message
          ? `请求出错：${err.message}`
          : "Something went wrong. Please try again."
      },
    }),
  })
}
