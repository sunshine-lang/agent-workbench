import { createOpenAICompatible } from "@ai-sdk/openai-compatible"

import { type ThinkingMode } from "@/lib/models"

const BUDGET_BY_MODE: Partial<Record<ThinkingMode, number>> = {
  low: 2048,
  medium: 4096,
  high: 8192,
}

function makeProvider(mode: ThinkingMode) {
  return createOpenAICompatible({
    name: "siliconflow",
    baseURL: "https://api.siliconflow.cn/v1",
    apiKey: process.env.SILICONFLOW_API_KEY,
    ...(mode !== "auto"
      ? {
          transformRequestBody: (body) => {
            if (mode === "off") {
              return { ...body, enable_thinking: false }
            }
            return {
              ...body,
              enable_thinking: true,
              thinking_budget: BUDGET_BY_MODE[mode],
            }
          },
        }
      : {}),
  })
}

const providers: Record<ThinkingMode, ReturnType<typeof makeProvider>> = {
    auto: makeProvider("auto"),
    off: makeProvider("off"),
    low: makeProvider("low"),
    medium: makeProvider("medium"),
    high: makeProvider("high"),
  }

export const siliconflow = {
  chat: (modelId: string, thinkingMode: ThinkingMode = "auto") =>
    providers[thinkingMode].chatModel(modelId),
}
