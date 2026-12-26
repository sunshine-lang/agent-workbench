// Shared wire types only. Credentials and environment access stay in providers.ts.
export const PROVIDER_IDS = [
  "siliconflow",
  "openai",
  "openrouter",
  "deepseek",
  "custom",
] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]
export type ThinkingStyle = "none" | "openai_effort" | "siliconflow_budget"

export function isProviderId(value: unknown): value is ProviderId {
  return PROVIDER_IDS.some((id) => id === value)
}

// Keep the original SiliconFlow keys in sessions, backups and preferences.
// A pipe cannot occur in a valid API model ID.
export function modelKey(model: { id: string; provider?: ProviderId }) {
  return !model.provider || model.provider === "siliconflow"
    ? model.id
    : model.provider + "|" + model.id
}

export const PROVIDER_NAMES: Record<ProviderId, string> = {
  siliconflow: "SiliconFlow",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  deepseek: "DeepSeek",
  custom: "自定义网关",
}

export interface ProviderStatus {
  id: ProviderId
  name: string
  baseURL: string
  defaultBaseURL: string
  thinkingStyle: ThinkingStyle
  source: "env" | "override" | "unconfigured"
  overridden: boolean
  configured: boolean
  hasKey: boolean
  keyHint: string
}

export interface ProviderCatalog {
  locked: boolean
  providers: ProviderStatus[]
}
