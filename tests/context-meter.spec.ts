import { connected } from "./provider-fixture"
import { mock } from "node:test"
import { expect, test, type Page } from "@playwright/test"
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test"

import { POST } from "../app/api/chat/route"
import { getContextLimit } from "../lib/models"
import { readBackup } from "../lib/session-backup"
import { modelClient } from "../lib/siliconflow"
import type { ChatUsageMetadata } from "../tools"
import { readFileTool } from "../tools/workspace"

const counts = { input: 56_000, output: 8_000, reasoning: 2_000, total: 64_000 }
const measured = { ...counts, modelId: "mock", limit: 128_000 }
const session = (usage?: ChatUsageMetadata) => ({
  id: "test",
  title: "用量测试",
  updatedAt: 1,
  messages: usage
    ? [
        {
          id: "reply",
          role: "assistant",
          metadata: { usage },
          parts: [{ type: "text", text: "上一条回复" }],
        },
      ]
    : [],
})

// Seed a pre-upgrade 1M setting. Use the actual route and SDK, with both
// the provider and read_file stubbed so no files or live keys are needed.
async function openChat(
  page: Page,
  usage?: ChatUsageMetadata,
  allowMockChat = false
) {
  await page.addInitScript((saved) => {
    if (sessionStorage.getItem("seeded")) return
    sessionStorage.setItem("seeded", "yes")
    localStorage.setItem(
      "workbench-settings-v1",
      JSON.stringify({
        customModels: [
          { id: "mock", name: "示例一" },
          { id: "test/qwen3", name: "示例二" },
        ],
      })
    )
    localStorage.setItem(
      "context-budget-by-model-v1",
      JSON.stringify({ mock: 1_000_000 })
    )
    localStorage.setItem("chat-sessions-v1", JSON.stringify([saved]))
  }, session(usage))
  await page.route("**/api/**", async (route) => {
    const req = route.request()
    const pathname = new URL(req.url()).pathname
    if (pathname === "/api/models") return route.fulfill({ json: connected })
    if (pathname === "/api/workspace")
      return route.fulfill({ json: { files: [] } })
    if (pathname !== "/api/chat" || !allowMockChat) return route.abort()
    const response = await POST(
      new Request(req.url(), { method: "POST", body: req.postData() })
    )
    await route.fulfill({
      status: response.status,
      contentType: "text/event-stream",
      body: await response.text(),
    })
  })
  await page.goto("/")
}

test.afterEach(() => mock.restoreAll())

test("旧设置和无效值都不能绕过工作台的模型上限", () => {
  for (const budget of [
    300_000,
    600_000,
    "1000000",
    undefined,
    0,
    -1,
    {},
    Infinity,
  ]) {
    expect(getContextLimit("test/other", budget)).toBe(128_000)
    expect(getContextLimit("test/Qwen3", budget)).toBe(131_072)
  }
})

async function openMultiStepReply(page: Page, lastHits?: number) {
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      const first = prompt.at(-1)?.role === "user"
      const input = first ? 4_000 : counts.input
      const cacheRead = first ? 1_000 : lastHits
      return {
        stream: convertArrayToReadableStream([
          ...(first
            ? [
                {
                  type: "tool-call" as const,
                  toolCallId: "call1",
                  toolName: "read_file",
                  input: JSON.stringify({ path: "demo.md" }),
                },
              ]
            : [
                { type: "text-start" as const, id: "reply" },
                { type: "text-delta" as const, id: "reply", delta: "完成" },
                { type: "text-end" as const, id: "reply" },
              ]),
          {
            type: "finish",
            finishReason: {
              unified: first ? "tool-calls" : "stop",
              raw: undefined,
            },
            usage: {
              inputTokens: {
                total: input,
                noCache: input - (cacheRead ?? 0),
                cacheRead,
                cacheWrite: 0,
              },
              outputTokens: { total: 8_000, text: 6_000, reasoning: 2_000 },
            },
          },
        ]),
      }
    },
  })
  mock.method(modelClient, "chat", () => ({ model }))
  mock.method(readFileTool, "execute", async () => ({
    path: "demo.md",
    content: "A",
    size: 1,
    lines: 1,
  }))
  await openChat(page, undefined, true)
  await expect(page.getByLabel("上下文暂无用量")).toBeVisible()
  await page.locator("textarea").fill("查看示例")
  await page.locator("textarea").press("Enter")
  const meter = page.getByRole("button", { name: "上下文已用 50%" })
  await meter.hover()
  expect(model.doStreamCalls).toHaveLength(2)
  const popup = page.getByRole("dialog", { name: "上下文用量" })
  await expect(popup).toBeVisible()
  return { meter, popup }
}

test("只用最后一步的缓存命中，缓存和思考均不重复计入，刷新后保留", async ({
  page,
}) => {
  const { meter, popup } = await openMultiStepReply(page, 32_000)
  await expect(popup.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "50"
  )
  await expect(popup).toContainText("已用 64,000")
  await expect(popup).toContainText("上限 128,000")
  await expect(popup.getByRole("term")).toHaveText([
    "输入",
    "其中缓存命中",
    "输出",
    "其中思考",
  ])
  await expect(popup.getByRole("definition")).toHaveText([
    "56,000",
    "32,000",
    "8,000",
    "2,000",
  ])
  await page.reload()
  await expect(meter).toBeVisible()
  await meter.hover()
  await expect(popup).toContainText("32,000")
})

test("最后一步没有缓存统计时不沿用上一步的命中数", async ({ page }) => {
  const { popup } = await openMultiStepReply(page)
  await expect(popup).toContainText("已用 64,000")
  await expect(popup).not.toContainText("其中缓存命中")
})

test("明确报告零命中时显示 0", async ({ page }) => {
  const { popup } = await openMultiStepReply(page, 0)
  await expect(popup).toContainText("其中缓存命中")
  await expect(popup.getByRole("definition")).toHaveText([
    "56,000",
    "0",
    "8,000",
    "2,000",
  ])
})

test("上限和菜单一致，切换模型后不沿用上一模型的百分比", async ({ page }) => {
  await openChat(page, { ...measured, cachedInput: 32_000 })
  await page.getByRole("button", { name: /模型 示例一/ }).click()
  const menu = page.getByRole("menu", { name: "模型与上下文" })
  await expect(menu.getByRole("menuitem", { name: /^上下文/ })).toContainText(
    "128K"
  )
  await expect(menu).not.toContainText("1M")
  await expect(menu).not.toContainText(/已切换模型|用量|缓存命中|%/)
  await menu.getByRole("menuitem", { name: /^模型/ }).hover()
  await page.getByRole("menuitemradio", { name: "示例二" }).click()
  await page.getByLabel("上下文暂无用量").hover()
  const popup = page.getByRole("dialog", { name: "上下文用量" })
  await expect(popup).toContainText("131,072")
  await expect(popup).toContainText("已切换模型")
  await expect(popup).not.toContainText(/缓存命中|32,000/)
  await expect(popup.getByRole("progressbar")).toHaveCount(0)
  await page.getByRole("button", { name: /模型 示例二/ }).click()
  await menu.getByRole("menuitem", { name: /^上下文/ }).hover()
  await expect(page.getByRole("menuitemradio", { name: "128K" })).toBeChecked()
})

test("新会话的用量提示只显示在上下文圆圈中", async ({ page }) => {
  await openChat(page)
  await page.getByRole("button", { name: /模型 示例一/ }).click()
  const menu = page.getByRole("menu", { name: "模型与上下文" })
  await expect(menu.getByRole("menuitem", { name: /^上下文/ })).toBeVisible()
  await expect(menu).not.toContainText("用量")
  await expect(menu.getByRole("progressbar")).toHaveCount(0)
  await page.keyboard.press("Escape")
  await page.getByLabel("上下文暂无用量").hover()
  const popup = page.getByRole("dialog", { name: "上下文用量" })
  await expect(popup).toContainText("模型返回用量后")
})

test("没有模型信息的旧对话不会随列表切换模型或沿用用量", async ({ page }) => {
  await openChat(page, counts)
  await page.getByRole("button", { name: /本地工作台/ }).click()
  await page.getByRole("button", { name: "移除 示例一" }).click()
  await page.keyboard.press("Escape")
  const reselect = page.getByRole("button", { name: /模型 请重新选择模型/ })
  await expect(reselect).toBeVisible()
  await page.reload()
  await reselect.click()
  await page.getByRole("menuitem", { name: /^模型/ }).hover()
  await page.getByRole("menuitemradio", { name: "示例二" }).click()
  await expect(page.getByRole("button", { name: /模型 示例二/ })).toBeVisible()
  await expect(page.getByLabel("上下文暂无用量")).toBeVisible()
})

test("最新回复没有统计时，不借用上一条的用量", async ({ page }) => {
  await openChat(page, measured)
  await expect(page.getByLabel("上下文已用 50%")).toBeVisible()
  await page.route("**/api/chat", (route) =>
    route.fulfill({
      contentType: "text/event-stream",
      body: [
        { type: "start", messageId: "next" },
        { type: "text-start", id: "new" },
        { type: "text-delta", id: "new", delta: "本次没有统计" },
        { type: "text-end", id: "new" },
        { type: "finish" },
      ]
        .map((chunk) => "data: " + JSON.stringify(chunk) + "\n\n")
        .join(""),
    })
  )
  await page.locator("textarea").fill("再试一次")
  await page.locator("textarea").press("Enter")
  await expect(page.getByText("本次没有统计")).toBeVisible()
  await expect(page.getByLabel("上下文暂无用量")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("上下文暂无用量")).toBeVisible()
})

test("备份兼容旧用量，保留模型、上限和缓存命中记录", async () => {
  for (const usage of [
    counts,
    measured,
    { ...measured, cachedInput: 32_000 },
    { ...measured, cachedInput: 0 },
    { ...measured, cachedInput: null },
  ]) {
    const restored = await readBackup(JSON.stringify([session(usage)]))
    expect(restored[0].messages[0].metadata?.usage).toEqual(usage)
  }
})

test.describe("触屏", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
  test("轻点可查看旧记录的估算，小用量不会显示成 0%", async ({ page }) => {
    await openChat(page, { input: 62, output: 2, reasoning: 0, total: 64 })
    await page.getByRole("button", { name: "上下文已用 <1%" }).tap()
    const popup = page.getByRole("dialog", { name: "上下文用量" })
    await expect(popup).toContainText("估算")
    await expect(popup).not.toContainText("其中缓存命中")
    await expect(popup).toContainText("上限 128,000")
    await expect(popup).toBeInViewport({ ratio: 1 })
  })
})
