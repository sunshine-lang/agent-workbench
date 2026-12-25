// Offline snapshot of SiliconFlow's published contextLen values (tokens).
// The live catalog takes precedence. Never infer capacity from a display name.
export type ModelWindows = Readonly<Record<string, number>>

const snapshot: Record<number, string[]> = {
  8192: ["deepseek-ai/DeepSeek-OCR"],
  32768: [
    "Qwen/Qwen2.5-7B-Instruct",
    "Qwen/Qwen2.5-14B-Instruct",
    "Qwen/Qwen2.5-32B-Instruct",
    "Qwen/Qwen2.5-72B-Instruct",
    "THUDM/GLM-4-9B-0414",
    "THUDM/GLM-4-32B-0414",
    "tencent/Hunyuan-MT-7B",
  ],
  65536: [
    "Qwen/Qwen3-Omni-30B-A3B-Captioner",
    "Qwen/Qwen3-Omni-30B-A3B-Instruct",
    "Qwen/Qwen3-Omni-30B-A3B-Thinking",
  ],
  131072: [
    "Qwen/Qwen2.5-72B-Instruct-128K",
    "Qwen/Qwen3-8B",
    "Qwen/Qwen3-14B",
    "Qwen/Qwen3-32B",
    "THUDM/GLM-Z1-9B-0414",
    "deepseek-ai/DeepSeek-R1-0528-Qwen3-8B",
    "inclusionAI/Ling-flash-2.0",
    "zai-org/GLM-4.5-Air",
  ],
  163840: [
    "deepseek-ai/DeepSeek-R1",
    "deepseek-ai/DeepSeek-V3",
    "deepseek-ai/DeepSeek-V3.1-Terminus",
    "deepseek-ai/DeepSeek-V3.2",
  ],
  202752: ["zai-org/GLM-5.1"],
  262144: [
    "ByteDance-Seed/Seed-OSS-36B-Instruct",
    "moonshotai/Kimi-K2.5",
    "moonshotai/Kimi-K2.6",
    "moonshotai/Kimi-K2.7-Code",
    "Qwen/Qwen3-30B-A3B-Instruct-2507",
    "Qwen/Qwen3-Coder-30B-A3B-Instruct",
    "Qwen/Qwen3-Coder-480B-A35B-Instruct",
    "Qwen/Qwen3-VL-8B-Instruct",
    "Qwen/Qwen3-VL-8B-Thinking",
    "Qwen/Qwen3-VL-30B-A3B-Instruct",
    "Qwen/Qwen3-VL-32B-Instruct",
    "Qwen/Qwen3-VL-32B-Thinking",
    "Qwen/Qwen3.5-4B",
    "Qwen/Qwen3.5-9B",
    "Qwen/Qwen3.5-27B",
    "Qwen/Qwen3.5-35B-A3B",
    "Qwen/Qwen3.6-27B",
    "Qwen/Qwen3.6-35B-A3B",
    "Qwen/Qwen3.8-27B",
  ],
  1048576: [
    "deepseek-ai/DeepSeek-V4-Flash",
    "deepseek-ai/DeepSeek-V4-Pro",
    "deepseek-ai/DeepSeek-V4.1-Flash",
    "zai-org/GLM-5.2",
    "zai-org/GLM-5.3",
    "zai-org/GLM-5.3-Flash",
    "meituan-longcat/LongCat-2.0",
    "XingChenAGI/Xing4.1-Preview",
  ],
}
const offline = new Map<string, number>()
for (const [size, ids] of Object.entries(snapshot)) {
  for (const id of ids) offline.set(id.toLowerCase(), Number(size))
}

export function validWindow(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
}

export function modelWindow(modelId: string, catalog?: ModelWindows) {
  const key = modelId.trim().toLowerCase()
  const base = key.replace(/^pro\//, "")
  const live = catalog?.[key] ?? catalog?.[base]
  return validWindow(live) ? live : offline.get(base)
}
