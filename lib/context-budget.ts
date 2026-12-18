const OUTPUT_RESERVE = 16_384
const PROMPT_RESERVE = 2_000

export interface CompactableMessage {
  role: string
  parts: ReadonlyArray<{ type: string }>
}

export function estimateTokens(text: string) {
  let tokens = 0
  for (let i = 0; i < text.length; i++) {
    tokens += text.charCodeAt(i) > 0xff ? 1 : 0.25
  }
  return Math.ceil(tokens)
}

function inputTokenBudget(sendLimit: number, extraTokens: number) {
  const room = sendLimit - OUTPUT_RESERVE - PROMPT_RESERVE - extraTokens
  return Math.max(1_500, room)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return null
}

function safeStringify(value: unknown) {
  try {
    return JSON.stringify(value) ?? ""
  } catch {
    return ""
  }
}

function messageTokens(message: CompactableMessage) {
  return estimateTokens(safeStringify(message.parts)) + 8
}

function messagesTokens(messages: readonly CompactableMessage[]) {
  return messages.reduce((sum, message) => sum + messageTokens(message), 0)
}

function toolHint(name: string, input: Record<string, unknown> | null) {
  const path = typeof input?.path === "string" ? input.path : ""
  const command = typeof input?.command === "string" ? input.command : ""
  const query = typeof input?.query === "string" ? input.query : ""
  if (name === "read_file" && path) return `读取 ${path}`
  if (name === "write_file" && path) return `写入 ${path}`
  if (name === "edit_file" && path) return `修改 ${path}`
  if (name === "delete_file" && path) return `删除 ${path}`
  if (name === "list_files") return "列出文件"
  if (name === "run_command" && command) return `运行 ${command.slice(0, 80)}`
  if (name === "web_search" && query) return `搜索 ${query.slice(0, 80)}`
  if (name === "github_repo") return "查看仓库"
  if (name === "ask_user") return "向用户提问"
  return name
}

function summaryLine(message: CompactableMessage) {
  const bits: string[] = []
  for (const part of message.parts) {
    const record = asRecord(part)
    if (!record) continue
    const type = typeof record.type === "string" ? record.type : ""
    if (type === "text" && typeof record.text === "string") {
      const text = record.text.replace(/\s+/g, " ").trim()
      if (text) bits.push(text)
    } else if (type.startsWith("tool-")) {
      bits.push(toolHint(type.slice(5), asRecord(record.input)))
    }
  }
  const body = bits.join("；").trim()
  if (!body) return null
  const clip = body.length > 120 ? `${body.slice(0, 120)}…` : body
  const role =
    message.role === "user"
      ? "用户"
      : message.role === "assistant"
        ? "助手"
        : "系统"
  return `- ${role}：${clip}`
}

function buildSummary(
  dropped: readonly CompactableMessage[],
  tokenBudget: number
) {
  const header = "更早的对话已压缩，最近的消息保持原文。"
  const lines = dropped
    .map(summaryLine)
    .filter((line): line is string => Boolean(line))
  let skipped = 0
  while (lines.length > 0) {
    const text = [
      header,
      skipped > 0 ? `更早还有 ${skipped} 轮已略过。` : "",
      ...lines,
    ]
      .filter(Boolean)
      .join("\n")
    if (estimateTokens(text) <= tokenBudget) return text
    lines.shift()
    skipped++
  }
  return header
}

function shrinkStrings(value: unknown, maxChars: number): unknown {
  if (typeof value === "string") {
    if (value.length <= maxChars) return value
    return `${value.slice(0, maxChars)}…(已截断)`
  }
  if (Array.isArray(value)) {
    return value.map((item) => shrinkStrings(item, maxChars))
  }
  const record = asRecord(value)
  if (!record) return value
  const next: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(record)) {
    next[key] = shrinkStrings(item, maxChars)
  }
  return next
}

function cloneMessage<T>(message: T): T {
  return structuredClone(message)
}

function shrinkOldest<T extends CompactableMessage>(
  kept: readonly T[],
  budget: number,
  summaryTokens: number
) {
  if (messagesTokens(kept) + summaryTokens <= budget) return kept.slice()
  const original = kept.map((message) => cloneMessage(message))
  const next = original.map((message) => cloneMessage(message))

  let cap = 8_000
  while (messagesTokens(next) + summaryTokens > budget && cap >= 160) {
    for (let i = 0; i < next.length - 1; i++) {
      next[i] = shrinkStrings(cloneMessage(original[i]), cap) as T
    }
    if (messagesTokens(next) + summaryTokens <= budget) return next
    cap = Math.floor(cap / 2)
  }

  cap = 8_000
  while (messagesTokens(next) + summaryTokens > budget && cap >= 160) {
    const last = next.length - 1
    next[last] = shrinkStrings(cloneMessage(original[last]), cap) as T
    cap = Math.floor(cap / 2)
  }
  return next
}

/**
 * Keep the newest turns that fit in sendLimit, and describe the dropped
 * turns in a short summary. sendLimit is already the smaller of the user's
 * budget and the model's real window.
 */
export function fitMessagesToBudget<T extends CompactableMessage>(
  messages: readonly T[],
  sendLimit: number,
  extraTokens = 0
): { messages: T[]; summary: string | null } {
  if (messages.length === 0) return { messages: [], summary: null }

  const budget = inputTokenBudget(sendLimit, extraTokens)
  let start = 0
  while (
    start < messages.length - 1 &&
    messagesTokens(messages.slice(start)) > budget
  ) {
    start++
  }

  let summary =
    start > 0
      ? buildSummary(
          messages.slice(0, start),
          Math.min(1_500, Math.floor(budget * 0.2))
        )
      : null

  while (
    summary &&
    start < messages.length - 1 &&
    messagesTokens(messages.slice(start)) + estimateTokens(summary) > budget
  ) {
    start++
    summary = buildSummary(
      messages.slice(0, start),
      Math.min(1_500, Math.floor(budget * 0.2))
    )
  }

  const kept = messages.slice(start)
  const summaryTokens = summary ? estimateTokens(summary) : 0
  if (messagesTokens(kept) + summaryTokens <= budget) {
    return { messages: kept.slice(), summary }
  }
  return {
    messages: shrinkOldest(kept, budget, summaryTokens),
    summary,
  }
}
