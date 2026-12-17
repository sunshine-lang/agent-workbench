export interface GatewayModel {
  id: string
  name: string
  contextWindow?: number
}

export function getContextWindow(
  modelId: string,
  models: GatewayModel[] = []
): number {
  const found = models.find((m) => m.id === modelId)
  if (found?.contextWindow) return found.contextWindow
  if (/qwen3/i.test(modelId)) return 131_072
  if (/deepseek/i.test(modelId)) return 128_000
  return 128_000
}

export type ThinkingMode = "auto" | "off" | "low" | "medium" | "high"

export const THINKING_MODES: Array<{
  value: ThinkingMode
  label: string
  description: string
}> = [
  { value: "auto", label: "自动", description: "模型自己决定" },
  { value: "low", label: "低", description: "少想一点，更快" },
  { value: "medium", label: "中", description: "普通任务" },
  { value: "high", label: "高", description: "多想一点，更慢" },
  { value: "off", label: "关闭", description: "不想，直接回答" },
]

const THINKING_STORAGE_KEY = "thinking-mode-by-model-v1"

export function loadThinkingMode(modelId: string): ThinkingMode {
  if (!modelId || typeof window === "undefined") return "auto"
  try {
    const raw = JSON.parse(localStorage.getItem(THINKING_STORAGE_KEY) ?? "{}")
    const value = raw?.[modelId]
    return isThinkingMode(value) ? value : "auto"
  } catch {
    return "auto"
  }
}

export function saveThinkingMode(modelId: string, mode: ThinkingMode) {
  if (!modelId || typeof window === "undefined") return
  let saved: Record<string, unknown> = {}
  try {
    saved = JSON.parse(localStorage.getItem(THINKING_STORAGE_KEY) ?? "{}")
  } catch {
    saved = {}
  }
  saved[modelId] = mode
  localStorage.setItem(THINKING_STORAGE_KEY, JSON.stringify(saved))
}

export function isThinkingMode(value: unknown): value is ThinkingMode {
  return (
    value === "auto" ||
    value === "off" ||
    value === "low" ||
    value === "medium" ||
    value === "high"
  )
}

export function isModelAllowed(id: string) {
  return id.length >= 2 && id.length <= 120 && /^[\w.:-]+(\/[\w.:-]+)*$/.test(id)
}
