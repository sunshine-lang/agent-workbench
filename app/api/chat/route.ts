import { randomBytes } from "node:crypto"
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  type LanguageModelUsage,
  streamText,
  toUIMessageStream,
  validateUIMessages,
} from "ai"

import {
  estimateTokens,
  fitMessagesToBudget,
  outputTokenBudget,
} from "@/lib/context-budget"
import { isProviderId, modelKey } from "@/lib/provider-types"
import { resolveProvider, providerError } from "@/lib/providers"
import { providerWindow } from "@/lib/provider-models"
import { modelClient } from "@/lib/siliconflow"
import {
  getContextLimit,
  effectiveWindow,
  validCustomWindow,
  isModelAllowed,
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

// The SDK signs the exact tool name, call ID and inputs on this local server.
const approvalSecret = randomBytes(32)

function cachedInputTokens(usage: LanguageModelUsage) {
  let count: unknown = usage.inputTokenDetails?.cacheReadTokens
  // OpenAI adapters default missing cache counts to zero. Check the original
  // receipt for an explicit zero or the compatible provider's alternate field.
  if (usage.raw && (count == null || count === 0)) {
    const details = usage.raw.prompt_tokens_details
    const reported =
      details && typeof details === "object" && "cached_tokens" in details
        ? details.cached_tokens
        : undefined
    count = reported ?? usage.raw.prompt_cache_hit_tokens
  }
  // The SDK merges step metadata. Missing values must clear earlier hits.
  return typeof count === "number" &&
    Number.isSafeInteger(count) &&
    count >= 0 &&
    count <= (usage.inputTokens ?? 0)
    ? count
    : null
}

// This endpoint is public and spends model provider (and Tavily, when search runs)
// credits on every request. See the README before exposing it beyond this machine.
export async function POST(req: Request) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const model = (body as { model?: unknown })?.model
  const requestedProvider = (body as { provider?: unknown })?.provider
  const providerId =
    requestedProvider === undefined ? "siliconflow" : requestedProvider
  if (!isProviderId(providerId))
    return Response.json({ error: "未知的模型厂商。" }, { status: 400 })
  const customWindow = (body as { customWindow?: unknown })?.customWindow
  if (customWindow !== undefined && !validCustomWindow(customWindow))
    return Response.json({ error: "自定义上下文上限无效。" }, { status: 400 })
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
    snippets.push(
      `### ${file.name} (uploaded attachment)\n\`\`\`\n${content}\n\`\`\``
    )
  }
  if (snippets.length > 0) {
    contextSection = `\n\nThe user attached the following files for context:\n\n${snippets.join("\n\n")}`
  }

  const thinkingMode = normalizeThinkingMode(
    (body as { thinkingMode?: unknown })?.thinkingMode
  )
  // Resolve capacity independently of the client, including for restored chats.
  let client
  let officialWindow
  try {
    const provider = await resolveProvider(providerId)
    client = modelClient.chat(provider, modelId, thinkingMode)
    officialWindow = await providerWindow(provider, modelId)
  } catch (error) {
    return providerError(error)
  }
  const key = modelKey({ id: modelId, provider: providerId })
  const sendLimit = getContextLimit(
    key,
    (body as { contextBudget?: unknown })?.contextBudget,
    effectiveWindow(officialWindow, customWindow)
  )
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
    ...client,
    onError: () => {},
    onWarning: () => {},
    system:
      'You are an AI workbench assistant. You have access to a local workspace/ folder via list_files, read_file, edit_file, write_file, delete_file, and run_command, and to web_search for public web search. Pass paths relative to workspace/ (e.g. "todo.html", not "workspace/todo.html"). When modifying an existing file, ALWAYS prefer edit_file (search-and-replace) over write_file so edits are fast and never truncated; use write_file only when creating new files or replacing small files completely. Prefer web_search over shell commands when you need information from the internet. Always reply in the user\'s language.' +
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
    maxOutputTokens: outputTokenBudget(sendLimit),
    abortSignal: req.signal,
  })

  // A reply after ask_user continues the last message, so count its parts.
  const lastMessage = messages.at(-1)
  let reasoningCount =
    lastMessage?.role === "assistant"
      ? lastMessage.parts.filter((part) => part.type === "reasoning").length
      : 0
  const reasoningStarts = new Map<string, { index: number; time: number }>()
  let sawStep = false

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

        // A tool loop can call the model several times. Its cumulative usage
        // is not the size of any one context window.
        if (part.type === "finish-step") sawStep = true
        const usage =
          part.type === "finish-step"
            ? part.usage
            : part.type === "finish" && !sawStep
              ? part.totalUsage
              : undefined
        if (!usage) return undefined

        const input = usage.inputTokens ?? 0
        const output = usage.outputTokens ?? 0
        return {
          usage: {
            modelId: key,
            limit: sendLimit,
            input,
            cachedInput: cachedInputTokens(usage),
            output,
            reasoning: usage.outputTokenDetails?.reasoningTokens ?? 0,
            total: usage.totalTokens ?? input + output,
          },
        }
      },
      // Only rewrite the chat stream error. Tool failures keep their own text.
      redactToolErrors: false,
      onError: () => "模型请求失败，请检查厂商、密钥、网络或模型权限。",
    }),
  })
}
