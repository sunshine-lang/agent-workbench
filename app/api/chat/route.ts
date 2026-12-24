import { randomBytes } from "node:crypto"
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  streamText,
  toUIMessageStream,
  validateUIMessages,
} from "ai"

import { formatChatErrorMessage } from "@/lib/chat-errors"
import {
  estimateTokens,
  fitMessagesToBudget,
} from "@/lib/context-budget"
import { siliconflow } from "@/lib/siliconflow"
import {
  getContextWindow,
  isModelAllowed,
  normalizeContextBudget,
  normalizeThinkingMode,
} from "@/lib/models"
import {
  normalizePermissionMode,
  permissionSystemNote,
  PLAN_MODE_NOTE,
} from "@/lib/permissions"
import { readWorkspaceFile } from "@/lib/workspace-fs"
import { getTools, type ChatUIMessage } from "@/tools"
import { fileHistoryTools } from "@/tools/workspace"

export const maxDuration = 120

const MAX_OUTPUT_TOKENS = 16384

// The SDK signs the exact tool name, call ID and inputs on this local server.
const approvalSecret = randomBytes(32)

// This endpoint is public and spends SiliconFlow (and Tavily, when search runs)
// credits on every request. See the README before exposing it beyond this machine.
export async function POST(req: Request) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const model = (body as { model?: unknown })?.model
  const modelId = typeof model === "string" ? model.trim() : ""

  if (!isModelAllowed(modelId)) {
    return Response.json(
      { error: "请先在设置里添加一个可用模型。" },
      { status: 400 }
    )
  }

  const requestedMode = (body as { permissionMode?: unknown })?.permissionMode
  const planMode = (body as { planMode?: unknown })?.planMode === true
  const permissionMode = normalizePermissionMode(requestedMode)

  const tools = getTools(modelId, planMode, permissionMode)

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

  const thinkingMode = normalizeThinkingMode(
    (body as { thinkingMode?: unknown })?.thinkingMode
  )
  const contextBudget = normalizeContextBudget(
    (body as { contextBudget?: unknown })?.contextBudget
  )
  const sendLimit = Math.min(contextBudget, getContextWindow(modelId))
  const fitted = fitMessagesToBudget(
    messages,
    sendLimit,
    estimateTokens(contextSection)
  )
  const summarySection = fitted.summary
    ? `\n\nEarlier turns were compressed to fit the context budget. Recent messages are verbatim.\n\n${fitted.summary}`
    : ""

  const undone = new Set(
    fitted.messages.flatMap(({ metadata }) =>
      Array.isArray(metadata?.undoneIds) ? metadata.undoneIds : []
    )
  )
  const result = streamText({
    model: siliconflow.chat(modelId, thinkingMode),
    system:
      "You are an AI workbench assistant. You have access to a local workspace/ folder via list_files, read_file, edit_file, write_file, delete_file, and run_command, and to web_search for public web search. Pass paths relative to workspace/ (e.g. \"todo.html\", not \"workspace/todo.html\"). When modifying an existing file, ALWAYS prefer edit_file (search-and-replace) over write_file so edits are fast and never truncated; use write_file only when creating new files or replacing small files completely. Prefer web_search over shell commands when you need information from the internet. Always reply in the user's language." +
      permissionSystemNote(permissionMode) +
      (planMode ? PLAN_MODE_NOTE : "") +
      contextSection +
      summarySection,
    messages: await convertToModelMessages(fitted.messages, {
      tools: fileHistoryTools(undone),
    }),
    tools,
    toolApproval: ({ toolCall }) =>
      permissionMode === "ask" &&
      ["write_file", "edit_file", "delete_file"].includes(toolCall.toolName)
        ? "user-approval"
        : undefined,
    experimental_toolApprovalSecret: approvalSecret,
    // Approved edits in the same step may target the same file.
    toolCallConcurrency: permissionMode === "ask" ? 1 : undefined,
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
        if (part.type === "start") return { permissionMode }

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
      // Only rewrite the chat stream error. Tool failures keep their own text.
      redactToolErrors: false,
      onError: (err) => {
        console.error("[chat stream error]", err)
        return formatChatErrorMessage(err)
      },
    }),
  })
}
