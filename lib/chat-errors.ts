const BUSY_MESSAGE = "服务太忙了，请稍后再试。上游服务负载较高，通常稍等片刻即可。"
const GENERIC_MESSAGE = "请求失败，请稍后重试。"
const NETWORK_MESSAGE = "网络连不上，请稍后再试。"

const BUSY_PATTERNS = [
  /service unavailable/i,
  /\b503\b/,
  /too busy/i,
  /system is too busy/i,
  /50508/,
]

function errorText(raw: unknown): string {
  if (raw instanceof Error) return raw.message
  if (typeof raw === "string") return raw
  return ""
}

/** Turn AI SDK / provider errors into short Chinese copy for the chat UI. */
export function formatChatErrorMessage(raw: unknown): string {
  const text = errorText(raw).trim()
  if (!text) return GENERIC_MESSAGE
  if (
    text.startsWith(BUSY_MESSAGE) ||
    text.startsWith(GENERIC_MESSAGE) ||
    text.startsWith(NETWORK_MESSAGE)
  ) {
    return text
  }

  const body = text.replace(/^请求出错：/, "")

  if (BUSY_PATTERNS.some((pattern) => pattern.test(body))) {
    return BUSY_MESSAGE
  }

  if (/ECONNRESET|ETIMEDOUT|ENOTFOUND|fetch failed|network error/i.test(body)) {
    return NETWORK_MESSAGE
  }

  if (/请先在设置里添加/.test(body)) return body

  if (body.length > 160 || /AI_[A-Z]/.test(body)) {
    return GENERIC_MESSAGE
  }

  return text.startsWith("请求出错：") ? text : `请求出错：${body}`
}