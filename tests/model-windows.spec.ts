import { mock } from "node:test"
import { expect, test } from "@playwright/test"
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test"
import { POST } from "../app/api/chat/route"
import { modelClient } from "../lib/siliconflow"
import {
  createWindowCatalog,
  parseModelWindows,
} from "../lib/siliconflow-catalog"
import { modelWindow } from "../lib/model-windows"
import { formatBudget, getContextLimit, getModelProfile } from "../lib/models"

const glm = "zai-org/GLM-5.3"

const script = (part: string) =>
  "<script>self.__next_f.push(" + JSON.stringify([1, part]) + ")</script>"

test("官方目录按完整型号读取实际数值，跳过无效、非对话和已下架条目", () => {
  const model = {
    modelName: glm,
    contextLen: 1048576,
    subType: "chat",
    status: "normal",
  }
  const models = [
    model,
    { ...model, modelName: "Example/New", contextLen: 202752 },
    { ...model, modelName: "Example/Image", subType: "image" },
    { ...model, modelName: "Example/Disabled", status: "disable" },
    ...[0, -8, 100.5, null, "1M"].map((contextLen, i) => ({
      ...model,
      modelName: "Example/Bad" + i,
      contextLen,
    })),
    null,
  ]
  const line =
    "4:" +
    JSON.stringify(["$", "div", null, { children: [null, { models }] }]) +
    "\n"
  const html =
    "<script>self.__next_f.push([1,invalid])</script>" +
    script(line.slice(0, 65)) +
    script(line.slice(65))
  const map = parseModelWindows(html)
  expect(map).toEqual({ "zai-org/glm-5.3": 1048576, "example/new": 202752 })
  expect(modelWindow("example/NEW", map)).toBe(202752)
  expect(parseModelWindows("<html>加载中</html>")).toEqual({})
})

test("并发检查和聊天共用缓存，更新失败保留最近的有效值", async () => {
  const now = mock.method(Date, "now", () => 100)
  try {
    let calls = 0
    const read = createWindowCatalog(async () => {
      if (++calls > 1) throw new Error("offline")
      return { "example/new": 196608 }
    })
    const [a, b] = await Promise.all([read(), read()])
    expect(a).toEqual(b)
    expect(calls).toBe(1)
    now.mock.mockImplementation(() => 100 + 7 * 60 * 60 * 1000)
    expect(await read()).toEqual(a)
    expect(await read()).toEqual(a)
    expect(calls).toBe(2)
    const offline = createWindowCatalog(async () => {
      throw new Error("offline")
    })
    expect(modelWindow(glm, await offline())).toBe(1048576)
  } finally {
    now.mock.restore()
  }
})

test("发送时使用服务端目录的真实窗口，不接受客户端伪造的上限", async () => {
  const id = "Example/Short"
  const models = [
    { modelName: id, contextLen: 8192, subType: "chat", status: "normal" },
  ]
  const directory = mock.method(
    globalThis,
    "fetch",
    async () => new Response(script("1:" + JSON.stringify({ models }) + "\n"))
  )
  const model = new MockLanguageModelV4({
    doStream: async () => ({
      stream: convertArrayToReadableStream([
        { type: "text-start", id: "a" },
        { type: "text-delta", id: "a", delta: "收到" },
        { type: "text-end", id: "a" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: undefined },
          usage: {
            inputTokens: {
              total: 10,
              noCache: 10,
              cacheRead: 0,
              cacheWrite: 0,
            },
            outputTokens: { total: 2, text: 2, reasoning: 0 },
          },
        },
      ]),
    }),
  })
  const chat = mock.method(modelClient, "chat", () => ({ model }))
  try {
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          model: id,
          contextBudget: 1_000_000,
          contextWindow: 1_048_576,
          messages: [
            { id: "a", role: "user", parts: [{ type: "text", text: "测试" }] },
          ],
        }),
      })
    )
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('"limit":8192')
    expect(model.doStreamCalls[0].maxOutputTokens).toBe(4096)
    expect(directory.mock.callCount()).toBe(1)
    const [url, init] = directory.mock.calls[0].arguments
    expect(String(url)).toBe(
      "https://cloud.siliconflow.cn/open/models?types=chat"
    )
    expect(init?.headers).toBeUndefined()
  } finally {
    directory.mock.restore()
    chat.mock.restore()
  }
})

test("按公开规格生成档位，真实上限变化后覆盖离线值", () => {
  for (const id of [
    glm,
    "Pro/zai-org/GLM-5.3-Flash",
    "zai-org/GLM-5.2",
    "deepseek-ai/DeepSeek-V4.1-Flash",
  ]) {
    const p = getModelProfile(id)
    expect(p.window).toBe(1048576)
    expect(p.budgets.map(formatBudget)).toEqual(["300K", "600K", "1M"])
  }
  expect(getModelProfile("Unverified/GLM-5.3").window).toBeNull()
  const tuned = getModelProfile("LoRA/Qwen/Qwen2.5-32B-Instruct")
  expect(tuned.window).toBeNull()
  expect(tuned.budgets.map(formatBudget)).toEqual(["8K", "16K", "32K"])
  expect(
    getModelProfile("moonshotai/Kimi-K2.7-Code").budgets.map(formatBudget)
  ).toEqual(["64K", "128K", "256K"])
  expect(
    getModelProfile("deepseek-ai/DeepSeek-V3.2").budgets.map(formatBudget)
  ).toEqual(["64K", "128K", "160K"])
  expect(
    getModelProfile("Qwen/Qwen2.5-7B-Instruct").budgets.map(formatBudget)
  ).toEqual(["8K", "16K", "32K"])
  expect(getModelProfile("deepseek-ai/DeepSeek-OCR").budgets).toEqual([8192])
  const current = modelWindow(glm, { "zai-org/glm-5.3": 202752 })
  expect(getModelProfile(glm, current).budgets.map(formatBudget)).toEqual([
    "64K",
    "128K",
    "198K",
  ])
  expect(getContextLimit(glm, 1_000_000, current)).toBe(202752)
  expect(getContextLimit(glm, 128_000)).toBe(300_000)
  expect(getContextLimit("new/model", 1_000_000, 8192)).toBe(8192)
  for (const window of [
    4096, 8192, 32768, 65536, 98304, 128000, 131072, 163840, 196608, 202752,
    262144, 524288, 1048576, 2097152,
  ]) {
    const profile = getModelProfile("future/model", window)
    expect(profile.budgets).toContain(profile.initial)
    const labels = profile.budgets.map(formatBudget)
    expect(new Set(labels).size).toBe(labels.length)
    for (const amount of profile.budgets) {
      expect(amount).toBeLessThanOrEqual(window)
      expect(getContextLimit("future/model", amount, window)).toBe(amount)
    }
  }
})
