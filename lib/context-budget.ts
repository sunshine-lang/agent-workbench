const PROMPT_RESERVE = 2_000

// Preserve the existing reserve for 32K and larger windows. For smaller
// presets a fixed 16K reserve can consume all available input space.
export function outputTokenBudget(sendLimit: number) {
  return sendLimit >= 32_000 ? 16_384 : Math.max(1, Math.floor(sendLimit / 2))
}

export interface CompactableMessage {
  role: string
  parts: ReadonlyArray<{ type: string }>
}

// Keep the fractional cost until a whole string has been assembled.
function tokenWeight(text: string) {
  let tokens = 0
  for (let i = 0; i < text.length; i++) {
    tokens += text.charCodeAt(i) > 0xff ? 1 : 0.25
  }
  return tokens
}

export function estimateTokens(text: string) {
  return Math.ceil(tokenWeight(text))
}

function inputTokenBudget(sendLimit: number, extraTokens: number) {
  const room =
    sendLimit - outputTokenBudget(sendLimit) - PROMPT_RESERVE - extraTokens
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

// As more messages fall out of the window, add just the new summary line.
// The retained lines are bounded by the summary budget, even for long chats.
function createSummary(limit: number) {
  const header = "更早的对话已压缩，最近的消息保持原文。"
  const lines: string[] = []
  let weight = tokenWeight(header)
  let skipped = 0
  let notice = ""

  return {
    append(message: CompactableMessage) {
      const line = summaryLine(message)
      if (!line) return
      lines.push(line)
      weight += tokenWeight("\n" + line)
      while (lines.length && weight + tokenWeight(notice) > limit) {
        weight -= tokenWeight("\n" + lines.shift()!)
        skipped++
        notice = `\n更早还有 ${skipped} 轮已略过。`
      }
    },
    get tokens() {
      return Math.ceil(weight + (lines.length ? tokenWeight(notice) : 0))
    },
    get text() {
      return lines.length ? [header + notice, ...lines].join("\n") : header
    },
  }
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

// Only the newest message can still be over budget once all older turns
// have been dropped. Each trial builds a fresh value from the original.
function shrinkMessage<T extends CompactableMessage>(
  message: T,
  budget: number
) {
  let result = message
  for (let cap = 8_000; cap >= 160; cap = Math.floor(cap / 2)) {
    result = shrinkStrings(message, cap) as T
    if (messageTokens(result) <= budget) break
  }
  return result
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
  const last = messages.length - 1
  let start = last
  let room = budget - messageTokens(messages[last])
  const costs: number[] = []

  // Walk backwards once. Keep the costs for any turns the summary displaces.
  while (start > 0 && room > 0) {
    const cost = messageTokens(messages[start - 1])
    if (cost > room) break
    costs.push(cost)
    room -= cost
    start--
  }

  if (start === 0 && room >= 0)
    return { messages: messages.slice(), summary: null }

  const summary = createSummary(Math.min(1_500, Math.floor(budget * 0.2)))
  for (let i = 0; i < start; i++) summary.append(messages[i])
  while (start < last && room < summary.tokens) {
    room += costs.pop()!
    summary.append(messages[start++])
  }

  const reserved = start > 0 ? summary.tokens : 0
  return {
    messages:
      room < reserved
        ? [shrinkMessage(messages[last], budget - reserved)]
        : messages.slice(start),
    summary: start > 0 ? summary.text : null,
  }
}
