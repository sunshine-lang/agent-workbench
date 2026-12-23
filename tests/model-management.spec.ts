import { connected } from "./provider-fixture"
import { expect, test, type Page } from "@playwright/test"

import { getContextLimit } from "../lib/models"
import { readBackup } from "../lib/session-backup"

const deep = {
  id: "deepseek-ai/DeepSeek-V4.1-Flash",
  name: "DeepSeek V4.1 Flash",
}
const qwen = { id: "Qwen/Qwen3-8B", name: "千问" }
const coder = { id: "Qwen/Qwen3-Coder-30B-A3B-Instruct", name: "写代码" }
const usage = {
  input: 56_000,
  output: 4_000,
  total: 60_000,
  reasoning: 0,
  modelId: deep.id,
  limit: 300_000,
}
const previous = {
  id: "notes",
  title: "整理笔记",
  updatedAt: 1,
  customTitle: true,
  messages: [
    {
      id: "reply",
      role: "assistant",
      metadata: { usage },
      parts: [{ type: "text", text: "上次的笔记" }],
    },
  ],
}

const trigger = (page: Page) => page.getByRole("button", { name: /^模型 / })
const picker = (page: Page) =>
  page.getByRole("menu", { name: "模型与上下文", exact: true })
const submenu = (page: Page, label: string) =>
  picker(page).getByRole("menuitem", { name: new RegExp("^" + label) })
const option = (page: Page, name: string) =>
  page.getByRole("menuitemradio", { name, exact: true })

async function choose(page: Page, label: string, name: string) {
  await trigger(page).click()
  await submenu(page, label).hover()
  await option(page, name).click()
  await expect(picker(page)).toBeHidden()
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: /本地工作台/ }).click()
  await page.getByRole("button", { name: "模型与 API" }).click()
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/api/models") return route.fulfill({ json: connected })
    if (path === "/api/workspace") return route.fulfill({ json: { files: [] } })
    return route.abort()
  })
  await page.addInitScript(
    ({ previous, models }) => {
      if (sessionStorage.getItem("seeded")) return
      sessionStorage.setItem("seeded", "yes")
      localStorage.setItem(
        "workbench-settings-v1",
        JSON.stringify({ customModels: models })
      )
      localStorage.setItem("chat-sessions-v1", JSON.stringify([previous]))
    },
    { previous, models: [qwen, deep, coder] }
  )
})

test("按模型 ID 校验服务端档位，旧设置不能突破模型上限", async () => {
  for (const limit of [300_000, 600_000, 1_000_000]) {
    expect(getContextLimit(deep.id, String(limit))).toBe(limit)
  }
  expect(getContextLimit(deep.id, Infinity)).toBe(300_000)
  expect(getContextLimit(qwen.id, 1_000_000)).toBe(131_072)
  expect(getContextLimit(coder.id, 262_144)).toBe(262_144)
  expect(getContextLimit("unknown/DeepSeek-V4.1-Flash", 1_000_000)).toBe(
    128_000
  )
  const restored = await readBackup(
    JSON.stringify([{ ...previous, modelId: coder.id }])
  )
  expect(restored[0].modelId).toBe(coder.id)
})

test("点击模型名打开三行菜单，悬浮模型一行只显示可选项", async ({ page }) => {
  await page.setViewportSize({ width: 505, height: 721 })
  await page.goto("/")
  await expect(trigger(page)).toContainText(deep.name)
  await trigger(page).hover()
  await expect(picker(page)).toBeHidden()
  await trigger(page).click()
  await expect(picker(page).getByRole("menuitem")).toHaveCount(3)
  await expect(submenu(page, "思考")).toContainText("中")
  await expect(submenu(page, "上下文")).toContainText("300K")
  await expect(submenu(page, "模型")).toContainText(deep.name)
  await expect(picker(page)).not.toContainText(/用量|60,000|%/)
  await expect(picker(page).getByRole("progressbar")).toHaveCount(0)
  await submenu(page, "模型").hover()
  await expect(option(page, deep.name)).toBeChecked()
  const list = page.getByRole("menu", { name: "模型", exact: true })
  await expect(list).toBeInViewport({ ratio: 1 })
  await expect(list).toHaveAttribute("data-side", "left")
  await expect(page.getByRole("menuitemradio")).toHaveText([
    qwen.name,
    deep.name,
    coder.name,
  ])
  await expect(page.getByRole("menu").getByRole("button")).toHaveCount(0)
  await expect(page.getByRole("menu").getByRole("combobox")).toHaveCount(0)
  await expect(page.getByText("管理模型", { exact: true })).toHaveCount(0)
  await expect(page.getByText("默认", { exact: true })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(picker(page)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(trigger(page)).toContainText(deep.name)
})

test("旧会话沿用上次模型，切档立即更新占比，发送使用所选档位", async ({
  page,
}) => {
  await page.goto("/")
  await expect(trigger(page)).toContainText(deep.name)
  const meter = page.getByRole("button", { name: /^上下文(已用|暂无用量)/ })
  await expect(meter).toHaveAccessibleName("上下文已用 20%")
  await choose(page, "上下文", "600K")
  await expect(meter).toHaveAccessibleName("上下文已用 10%")
  await choose(page, "上下文", "1M")
  await expect(meter).toHaveAccessibleName("上下文已用 6%")
  await choose(page, "思考", "高")
  await choose(page, "模型", qwen.name)
  await expect(meter).toHaveAccessibleName("上下文暂无用量")
  await trigger(page).click()
  await submenu(page, "上下文").hover()
  await expect(option(page, "128K")).toBeChecked()
  await expect(option(page, "1M")).toHaveCount(0)
  await option(page, "64K").click()
  await choose(page, "模型", deep.name)
  await expect(trigger(page)).toHaveAccessibleName(`模型 ${deep.name}，思考 高`)
  await expect(trigger(page).getByText("高", { exact: true })).toBeVisible()
  await expect(trigger(page)).not.toContainText("1M")
  await expect(meter).toHaveAccessibleName("上下文已用 6%")
  await meter.hover()
  const popup = page.getByRole("dialog", { name: "上下文用量" })
  await expect(popup).toContainText("已用 60,000")
  await expect(popup).toContainText("上限 1,000,000")
  await expect(popup).toContainText("模型上限1,048,576 tokens")
  await expect(popup.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "6"
  )
  await page.keyboard.press("Escape")
  await page.locator("textarea").fill("演示")
  const sent = page.waitForRequest("**/api/chat")
  await page.locator("textarea").press("Enter")
  expect((await sent).postDataJSON()).toMatchObject({
    model: deep.id,
    thinkingMode: "high",
    contextBudget: 1_000_000,
  })
})

test("服务端返回的新规格立即替换旧档位，圆圈和发送保持一致", async ({
  page,
}) => {
  let release!: () => void
  const ready = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route("**/api/models?check=1", async (route) => {
    await ready
    return route.fulfill({
      json: {
        ...connected,
        contextWindows: { [deep.id.toLowerCase()]: 202752 },
      },
    })
  })
  await page.goto("/")
  await expect(page.getByLabel("上下文已用 20%")).toBeVisible()
  release()
  await expect(page.getByLabel("上下文已用 46%")).toBeVisible()
  await trigger(page).click()
  await submenu(page, "上下文").hover()
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "64K",
    "128K",
    "198K",
  ])
  await option(page, "198K").click()
  await expect(page.getByLabel("上下文已用 30%")).toBeVisible()
  await openSettings(page)
  await expect(page.getByText("上下文 198K · 上限 198K")).toBeVisible()
  await page.keyboard.press("Escape")
  await page.locator("textarea").fill("演示")
  const sent = page.waitForRequest("**/api/chat")
  await page.locator("textarea").press("Enter")
  expect((await sent).postDataJSON()).toMatchObject({
    model: deep.id,
    contextBudget: 202752,
  })
})

test("切到 GLM 5.3 可以使用 1M，切到千问后按各模型记住档位", async ({
  page,
}) => {
  const glm = { id: "zai-org/GLM-5.3", name: "GLM 5.3" }
  await page.goto("/")
  await expect(trigger(page)).toContainText(deep.name)
  await page.evaluate((model) => {
    const key = "workbench-settings-v1"
    const settings = JSON.parse(localStorage.getItem(key)!)
    settings.customModels.push(model)
    localStorage.setItem(key, JSON.stringify(settings))
    localStorage.setItem(
      "context-budget-by-model-v1",
      JSON.stringify({ [model.id]: 128000 })
    )
  }, glm)
  await page.reload()
  await choose(page, "模型", glm.name)
  await trigger(page).click()
  await submenu(page, "上下文").hover()
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "300K",
    "600K",
    "1M",
  ])
  await option(page, "1M").click()
  await choose(page, "模型", qwen.name)
  await trigger(page).click()
  await submenu(page, "上下文").hover()
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "32K",
    "64K",
    "128K",
  ])
  await option(page, "64K").click()
  await choose(page, "模型", glm.name)
  await trigger(page).click()
  await expect(submenu(page, "上下文")).toContainText("1M")
})

test("设置页管理默认和置顶，刷新后仍保留各会话选择", async ({ page }) => {
  await page.goto("/")
  await choose(page, "模型", coder.name)
  await trigger(page).click()
  await expect(submenu(page, "思考")).toHaveCount(0)
  await submenu(page, "上下文").hover()
  await option(page, "256K").click()
  await openSettings(page)
  await page.getByRole("button", { name: "置顶 写代码" }).click()
  await page
    .getByRole("button", { name: "DeepSeek V4.1 Flash 设为默认" })
    .click()
  await page.keyboard.press("Escape")
  await expect(trigger(page)).toHaveText(coder.name)
  await page.getByRole("button", { name: "新建会话" }).click()
  await expect(trigger(page)).toContainText(deep.name)
  await page.getByText("整理笔记", { exact: true }).click()
  await expect(trigger(page)).toHaveText(coder.name)
  await page.reload()
  await expect(trigger(page)).toContainText(deep.name)
  await page.getByText("整理笔记", { exact: true }).click()
  await expect(trigger(page)).toHaveText(coder.name)
  await trigger(page).click()
  await expect(submenu(page, "上下文")).toContainText("256K")
  await submenu(page, "模型").hover()
  await expect(option(page, coder.name)).toBeChecked()
  await expect(page.getByRole("menuitemradio").first()).toHaveText(coder.name)
})

test("移除会话正在使用的模型后，必须重选才能发送", async ({ page }) => {
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("button", { name: "移除 " + deep.name }).click()
  await page.keyboard.press("Escape")
  await page.locator("textarea").fill("这条暂时不能发送")
  const send = page.getByRole("button", { name: "Send message" })
  await expect(send).toBeDisabled()
  await expect(trigger(page)).toContainText("请重新选择模型")
  await choose(page, "模型", qwen.name)
  await expect(send).toBeEnabled()
})

test("从服务列表添加模型后，保持原选择，支持键盘打开子菜单", async ({
  page,
}) => {
  const added = {
    id: "Example/New",
    name: "新模型",
    provider: "siliconflow",
    contextWindow: 524288,
  }
  await page.route("**/api/models?fetch=1", (route) =>
    route.fulfill({
      json: {
        ...connected,
        models: [added],
        contextWindows: { "example/new": 524288 },
      },
    })
  )
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("button", { name: "从硅基流动拉取模型列表" }).click()
  await expect(page.getByText("512K", { exact: true })).toBeVisible()
  await page
    .getByText(added.id, { exact: true })
    .locator("..")
    .getByRole("button", { name: "添加" })
    .click()
  await expect(page.getByText("已添加", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(trigger(page)).toContainText(deep.name)
  await trigger(page).press("Enter")
  await submenu(page, "模型").press("ArrowRight")
  await option(page, added.name).press("Enter")
  await expect(trigger(page)).toContainText(added.name)
  await expect(page.getByLabel("上下文暂无用量")).toBeVisible()
  await trigger(page).click()
  await submenu(page, "上下文").hover()
  await expect(page.getByRole("menuitemradio")).toHaveText([
    "128K",
    "256K",
    "512K",
  ])
})

test.describe("窄屏", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 730 } })
  test("触屏可以点选分级菜单，选择后收起", async ({ page }) => {
    await page.goto("/")
    const medium = trigger(page).getByText("中", { exact: true })
    await expect(medium).toBeVisible()
    await trigger(page).tap()
    await expect(picker(page)).toBeInViewport({ ratio: 1 })
    await submenu(page, "上下文").tap()
    await expect(option(page, "300K")).toBeChecked()
    await expect(option(page, "1M")).toBeInViewport({ ratio: 1 })
    await option(page, "1M").tap()
    await expect(picker(page)).toBeHidden()
    await expect(medium).toBeVisible()
    await expect(trigger(page)).not.toContainText("1M")
    await trigger(page).tap()
    await expect(submenu(page, "上下文")).toContainText("1M")
    await submenu(page, "模型").tap()
    await option(page, qwen.name).tap()
    await expect(trigger(page)).toContainText(qwen.name)
    await trigger(page).tap()
    await expect(submenu(page, "上下文")).toContainText("128K")
  })
})
