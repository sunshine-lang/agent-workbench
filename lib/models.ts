import { savePreference } from "@/lib/settings"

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
  return 128_000
}

// The catalog currently supplies IDs only. Use the same estimate when
// displaying the window and fitting the chat request, even for old budgets.
export function getContextLimit(modelId: string, budget: unknown): number {
  return Math.min(normalizeContextBudget(budget), getContextWindow(modelId))
}

export const CONTEXT_BUDGETS = [
  { value: 300_000, label: "300K" },
  { value: 600_000, label: "600K" },
  { value: 1_000_000, label: "1M" },
] as const

export type ContextBudget = (typeof CONTEXT_BUDGETS)[number]["value"]

export const DEFAULT_CONTEXT_BUDGET: ContextBudget = 300_000

const CONTEXT_BUDGET_STORAGE_KEY = "context-budget-by-model-v1"

export function isContextBudget(value: unknown): value is ContextBudget {
  return CONTEXT_BUDGETS.some((item) => item.value === value)
}

export function normalizeContextBudget(value: unknown): ContextBudget {
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    if (isContextBudget(parsed)) return parsed
  }
  return isContextBudget(value) ? value : DEFAULT_CONTEXT_BUDGET
}

export function loadContextBudget(modelId: string): ContextBudget {
  if (!modelId || typeof window === "undefined") return DEFAULT_CONTEXT_BUDGET
  try {
    const raw = JSON.parse(
      localStorage.getItem(CONTEXT_BUDGET_STORAGE_KEY) ?? "{}"
    )
    return normalizeContextBudget(raw?.[modelId])
  } catch {
    return DEFAULT_CONTEXT_BUDGET
  }
}

export function saveContextBudget(modelId: string, budget: ContextBudget) {
  if (!modelId || typeof window === "undefined") return
  let saved: Record<string, unknown> = {}
  try {
    saved = JSON.parse(localStorage.getItem(CONTEXT_BUDGET_STORAGE_KEY) ?? "{}")
  } catch {
    saved = {}
  }
  saved[modelId] = budget
  savePreference(CONTEXT_BUDGET_STORAGE_KEY, JSON.stringify(saved))
}

export type ThinkingMode = "low" | "medium" | "high" | "xhigh"

export const DEFAULT_THINKING_MODE: ThinkingMode = "medium"

export const THINKING_MODES: Array<{
  value: ThinkingMode
  label: string
}> = [
  { value: "low", label: "低" },
  { value: "medium", label: "中" },
  { value: "high", label: "高" },
  { value: "xhigh", label: "极高" },
]

const THINKING_STORAGE_KEY = "thinking-mode-by-model-v1"

export function loadThinkingMode(modelId: string): ThinkingMode {
  if (!modelId || typeof window === "undefined") return DEFAULT_THINKING_MODE
  try {
    const raw = JSON.parse(localStorage.getItem(THINKING_STORAGE_KEY) ?? "{}")
    return normalizeThinkingMode(raw?.[modelId])
  } catch {
    return DEFAULT_THINKING_MODE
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
  savePreference(THINKING_STORAGE_KEY, JSON.stringify(saved))
}

export function isThinkingMode(value: unknown): value is ThinkingMode {
  return (
    value === "low" ||
    value === "medium" ||
    value === "high" ||
    value === "xhigh"
  )
}

/** Map older saved values onto the four levels. */
export function normalizeThinkingMode(value: unknown): ThinkingMode {
  if (value === "xhigh" || value === "extra-high") return "xhigh"
  if (value === "high") return "high"
  if (value === "low" || value === "off") return "low"
  return DEFAULT_THINKING_MODE
}

export function isModelAllowed(id: string) {
  return id.length >= 2 && id.length <= 120 && /^[\w.:-]+(\/[\w.:-]+)*$/.test(id)
}
