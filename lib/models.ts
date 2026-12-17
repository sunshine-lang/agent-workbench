// SiliconFlow models. See https://cloud.siliconflow.cn/models.
export const MODELS = [
  {
    id: "deepseek-ai/DeepSeek-V4.1-Flash",
    name: "DeepSeek V4.1 Flash",
    contextWindow: 128_000,
  },
  {
    id: "deepseek-ai/DeepSeek-V3",
    name: "DeepSeek V3",
    contextWindow: 128_000,
  },
  {
    id: "Qwen/Qwen3-235B-A22B-Instruct-2507",
    name: "Qwen3 235B",
    contextWindow: 131_072,
  },
  {
    id: "deepseek-ai/DeepSeek-R1",
    name: "DeepSeek R1",
    contextWindow: 128_000,
  },
]

export const DEFAULT_MODEL = MODELS[0].id

export interface GatewayModel {
  id: string
  name: string
  contextWindow?: number
}

export function getContextWindow(
  modelId: string,
  models: GatewayModel[] = MODELS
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
  { value: "auto", label: "自动思考", description: "遵循模型默认行为" },
  { value: "off", label: "关闭思考", description: "更快响应，跳过推理过程" },
  { value: "low", label: "轻度思考", description: "简短推理（约 2k budget）" },
  { value: "medium", label: "标准思考", description: "均衡推理（约 4k budget）" },
  { value: "high", label: "深度思考", description: "复杂任务深入推理（约 8k budget）" },
]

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
  if (MODELS.some((model) => model.id === id)) return true
  // Allow user-added SiliconFlow model IDs (e.g. "Qwen/Qwen3-32B" or "Pro/deepseek-ai/DeepSeek-V3").
  return id.length >= 2 && id.length <= 120 && /^[\w.:-]+(\/[\w.:-]+)*$/.test(id)
}
