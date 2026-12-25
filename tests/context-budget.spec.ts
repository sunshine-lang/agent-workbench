import { expect, test } from "@playwright/test"

import {
  estimateTokens,
  fitMessagesToBudget,
  outputTokenBudget,
} from "../lib/context-budget"

test("长对话只计算一次每条候选消息的长度，同时为摘要留空间", () => {
  let calls = 0
  const rows = Array.from({ length: 400 }, (_, id) => {
    const parts = [{ type: "text", text: "中".repeat(2_000) }]
    Object.defineProperty(parts, "toJSON", {
      value() {
        calls++
        return this
      },
    })
    return { id, role: id % 2 ? "assistant" : "user", parts }
  })
  const { messages, summary } = fitMessagesToBudget(rows, 128_000)
  expect(calls).toBeLessThanOrEqual(rows.length)
  expect(messages.map((m) => m.id)).toEqual(rows.slice(347).map((m) => m.id))
  expect(summary).toContain("更早还有 336 轮已略过")
  expect(estimateTokens(summary!)).toBeLessThanOrEqual(1_500)
})

test("给附件留空间后，摘要保留文件操作和最近的原文", () => {
  const rows = [
    {
      role: "assistant",
      parts: [{ type: "tool-read_file", input: { path: "a.md" } }],
    },
    { role: "user", parts: [{ type: "text", text: "读".repeat(800) }] },
    { role: "assistant", parts: [{ type: "text", text: "答".repeat(800) }] },
  ]
  expect(fitMessagesToBudget([], 32_000)).toEqual({
    messages: [],
    summary: null,
  })
  expect(fitMessagesToBudget(rows, 32_000)).toEqual({
    messages: rows,
    summary: null,
  })
  const { messages, summary } = fitMessagesToBudget(rows, 32_000, 12_000)
  expect(messages).toEqual(rows.slice(-1))
  expect(summary).toContain("助手：读取 a.md")
  expect(summary).toContain("用户：" + "读".repeat(120) + "…")
})

test("最后一条消息超长时只缩短发送的副本", () => {
  const parts = [{ type: "text", text: "长".repeat(10_000) }]
  const noAttachments = fitMessagesToBudget([{ role: "user", parts }], 18_000)
  expect(noAttachments.messages[0].parts[0].text).toEqual(
    "长".repeat(4_000) + "…(已截断)"
  )
  const { messages, summary } = fitMessagesToBudget(
    [{ role: "user", parts }],
    18_000,
    6_000
  )
  expect(messages[0].parts[0].text).toEqual("长".repeat(1_000) + "…(已截断)")
  expect(summary).toBeNull()
  expect(parts[0].text).toHaveLength(10_000)
})

test("小窗口不会被预留的输出用完", () => {
  expect(outputTokenBudget(8_192)).toBe(4_096)
  expect(outputTokenBudget(32_000)).toBe(16_384)
  expect(outputTokenBudget(131_072)).toBe(16_384)
  const rows = [
    { role: "user", parts: [{ type: "text", text: "字".repeat(1800) }] },
  ]
  expect(fitMessagesToBudget(rows, 8192).messages).toEqual(rows)
})
