import { modelWindow, validWindow } from "@/lib/model-windows"
import { savePreference } from "@/lib/settings"

export interface GatewayModel {
  id: string
  name: string
  pinned?: boolean
  contextWindow?: number
}

export type ContextBudget = number
const long = [300_000, 600_000, 1_000_000] as const
const CONTEXT_BUDGET_STORAGE_KEY = "context-budget-by-model-v1"

function contextChoices(size: number): readonly number[] {
  // Keep the existing decimal presets for million-token models.
  if (size === 1_048_576 || size === 1_000_000) return long
  if (size === 128_000) return [32_000, 64_000, 128_000]
  // Use familiar steps below the exact limit, including odd windows like 198K.
  const below = 2 ** (Math.ceil(Math.log2(size)) - 1)
  return [below / 2, below].filter((n) => n >= 8192).concat(size)
}

export function getModelProfile(modelId: string, contextWindow?: number) {
  const id = modelId.toLowerCase().replace(/^pro\//, "")
  const window = validWindow(contextWindow)
    ? contextWindow
    : (modelWindow(id) ?? null)
  // Fine-tuned IDs without a published window can only estimate from the base.
  const baseEstimate = id.startsWith("lora/")
    ? modelWindow(id.slice(5))
    : undefined
  const budgets = contextChoices(
    window ?? baseEstimate ?? (id.includes("qwen3") ? 131_072 : 128_000)
  )
  const maximum = budgets[budgets.length - 1]
  const initial =
    maximum === 1_000_000
      ? 300_000
      : maximum > 131_072
        ? budgets[budgets.length - 2]
        : maximum
  const thinking = !/^qwen\/qwen3-coder-(30b-a3b|480b-a35b)-instruct$/.test(id)
  return { budgets, initial, window, thinking }
}

export function formatBudget(value: number) {
  if (value % 1_048_576 === 0) return value / 1_048_576 + "M"
  if (value % 1_000_000 === 0) return value / 1_000_000 + "M"
  if (value % 1000 === 0) return value / 1000 + "K"
  if (value % 1024 === 0) return value / 1024 + "K"
  return value.toLocaleString("zh-CN")
}

export function getContextLimit(
  modelId: string,
  budget: unknown,
  contextWindow?: number
): ContextBudget {
  const { budgets, initial } = getModelProfile(modelId, contextWindow)
  const value = typeof budget === "string" ? Number(budget) : budget
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0)
    return initial
  if (budgets.includes(value)) return value
  const maximum = budgets[budgets.length - 1]
  // Older versions offered longer windows even on smaller models.
  if (value > maximum) return maximum
  return initial
}

export function loadContextBudget(
  modelId: string,
  contextWindow?: number
): ContextBudget {
  const { initial } = getModelProfile(modelId, contextWindow)
  if (!modelId || typeof window === "undefined") return initial
  try {
    const raw = JSON.parse(
      localStorage.getItem(CONTEXT_BUDGET_STORAGE_KEY) ?? "{}"
    )
    return getContextLimit(modelId, raw?.[modelId], contextWindow)
  } catch {
    return initial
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
  return (
    id.length >= 2 && id.length <= 120 && /^[\w.:-]+(\/[\w.:-]+)*$/.test(id)
  )
}
