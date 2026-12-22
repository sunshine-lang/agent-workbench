import { createOpenAICompatible } from "@ai-sdk/openai-compatible"

import { getModelProfile, type ThinkingMode } from "@/lib/models"

const BUDGET_BY_MODE: Record<ThinkingMode, number> = {
  low: 2048,
  medium: 4096,
  high: 8192,
  xhigh: 16384,
}

function makeProvider(mode?: ThinkingMode) {
  return createOpenAICompatible({
    name: "siliconflow",
    baseURL: "https://api.siliconflow.cn/v1",
    apiKey: process.env.SILICONFLOW_API_KEY,
    transformRequestBody: (body) =>
      mode
        ? {
            ...body,
            enable_thinking: true,
            thinking_budget: BUDGET_BY_MODE[mode],
          }
        : body,
  })
}

const providers = {
  plain: makeProvider(),
  low: makeProvider("low"),
  medium: makeProvider("medium"),
  high: makeProvider("high"),
  xhigh: makeProvider("xhigh"),
}

export const siliconflow = {
  chat: (modelId: string, thinkingMode: ThinkingMode = "medium") =>
    providers[
      getModelProfile(modelId).thinking ? thinkingMode : "plain"
    ].chatModel(modelId),
}
