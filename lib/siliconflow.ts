import { createOpenAI } from "@ai-sdk/openai"
import { createOpenAICompatible } from "@ai-sdk/openai-compatible"

import { supportsThinking, type ThinkingMode } from "@/lib/models"
import { providerFetch, ProviderInputError } from "@/lib/provider-url"
import type { ResolvedProvider } from "@/lib/providers"

const BUDGET_BY_MODE: Record<ThinkingMode, number> = {
  low: 2048,
  medium: 4096,
  high: 8192,
  xhigh: 16384,
}

function compatible(
  provider: ResolvedProvider,
  id: string,
  mode: ThinkingMode
) {
  const { apiKey, baseURL, thinkingStyle } = provider
  const thinking = supportsThinking(id, thinkingStyle, provider.id)
  return createOpenAICompatible({
    name: provider.id,
    baseURL,
    apiKey: apiKey || undefined,
    fetch: providerFetch(provider),
    includeUsage: true,
    transformRequestBody: (body) => {
      if (!thinking) return body
      if (thinkingStyle === "siliconflow_budget")
        return {
          ...body,
          enable_thinking: true,
          thinking_budget: BUDGET_BY_MODE[mode],
        }
      return { ...body, reasoning_effort: mode === "xhigh" ? "high" : mode }
    },
  }).chatModel(id)
}

export const modelClient = {
  chat(provider: ResolvedProvider, id: string, mode: ThinkingMode) {
    if (!provider.configured)
      throw new ProviderInputError("请先在设置里配置 " + provider.name + "。")
    if (provider.id === "openai") {
      const model = createOpenAI({
        apiKey: provider.apiKey,
        baseURL: provider.baseURL,
        fetch: providerFetch(provider),
      }).chat(id)
      const reasoningEffort = mode === "xhigh" ? "high" : mode
      return {
        model,
        providerOptions: supportsThinking(id, provider.thinkingStyle)
          ? { openai: { reasoningEffort } }
          : undefined,
      }
    }
    return { model: compatible(provider, id, mode) }
  },
}
