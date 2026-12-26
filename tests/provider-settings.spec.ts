import { expect, test, type Page } from "@playwright/test"
import { connected, providerFixture } from "./provider-fixture"

const original = { id: "zai-org/GLM-5.3", name: "GLM 5.3" }
const base = "https://gateway.example.test/v1"
const custom = { ...original, provider: "custom", customWindow: 512000 }
const tab = (page: Page) => page.getByRole("button", { name: /^模型 / })
const row = (page: Page, name: string) =>
  page.getByRole("menuitem", { name: new RegExp("^" + name) })
const item = (page: Page, name: string) =>
  page.getByRole("menuitemradio", { name, exact: true })

async function start(page: Page, extra = false) {
  const providers = providerFixture.map((p) =>
    p.id === "custom"
      ? {
          ...p,
          baseURL: base,
          configured: true,
          hasKey: true,
          source: "override",
        }
      : p
  )
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === "/api/models")
      return route.fulfill({
        json: {
          ...connected,
          providers,
          contextWindows:
            url.searchParams.get("provider") === "custom"
              ? {}
              : { [original.id.toLowerCase()]: 1048576 },
        },
      })
    if (url.pathname === "/api/providers")
      return route.fulfill({ json: { providers, locked: false } })
    if (url.pathname === "/api/workspace")
      return route.fulfill({ json: { files: [] } })
    return route.abort()
  })
  await page.addInitScript(
    ({ original, extra, custom }) => {
      if (sessionStorage.getItem("initial")) return
      sessionStorage.setItem("initial", "yes")
      localStorage.setItem(
        "workbench-settings-v1",
        JSON.stringify({
          customModels: extra ? [original, custom] : [original],
          defaultModelId: original.id,
        })
      )
      localStorage.setItem(
        "context-budget-by-model-v1",
        JSON.stringify({ [original.id]: 600000 })
      )
      localStorage.setItem(
        "chat-sessions-v1",
        JSON.stringify([
          {
            id: "old",
            title: "旧会话",
            updatedAt: 42,
            modelId: original.id,
            customTitle: true,
            messages: [
              {
                id: "one",
                role: "assistant",
                parts: [{ type: "text", text: "原回复" }],
                metadata: {
                  usage: {
                    modelId: original.id,
                    total: 60000,
                    input: 56000,
                    output: 4000,
                    limit: 600000,
                  },
                },
              },
            ],
          },
        ])
      )
    },
    { original, custom, extra }
  )
  await page.goto("/")
  await expect(page.getByLabel("上下文已用 10%")).toBeVisible()
}

async function settings(page: Page) {
  await page.getByRole("button", { name: /本地工作台/ }).click()
  await expect(
    page.getByRole("group", { name: "选择模型厂商" }).getByRole("button")
  ).toHaveCount(5)
}
async function select(page: Page, label: string, name: string) {
  await tab(page).click()
  await row(page, label).hover()
  await item(page, name).click()
}

test("旧的硅基流动会话与同名自定义模型分开记录，发送原始 ID 和正确厂商", async ({
  page,
}) => {
  await start(page, true)
  await expect(tab(page)).toContainText("SiliconFlow")
  await select(page, "模型", "GLM 5.3 · 自定义网关")
  await expect(page.getByLabel("上下文暂无用量")).toBeVisible()
  await tab(page).click()
  await expect(row(page, "思考")).toHaveCount(0)
  await row(page, "上下文").hover()
  await expect(item(page, "512K")).toBeVisible()
  await item(page, "512K").click()
  await select(page, "模型", "GLM 5.3 · SiliconFlow")
  await expect(page.getByLabel("上下文已用 10%")).toBeVisible()
  await select(page, "模型", "GLM 5.3 · 自定义网关")
  await page.reload()
  await expect(tab(page)).toContainText("自定义网关")
  await tab(page).click()
  await expect(row(page, "上下文")).toContainText("512K")
  await page.keyboard.press("Escape")
  await page.locator("textarea").fill("你好")
  const request = page.waitForRequest("**/api/chat")
  await page.locator("textarea").press("Enter")
  const body = (await request).postDataJSON()
  expect(body).toMatchObject({
    model: original.id,
    provider: "custom",
    customWindow: 512000,
    contextBudget: 512000,
  })
  expect(body).not.toHaveProperty("apiKey")
  expect(body).not.toHaveProperty("baseURL")
})

test("可以手填和修改上限，拒绝超额，恢复自动后保留旧档位", async ({ page }) => {
  await start(page)
  await settings(page)
  const toggle = page.getByRole("button", { name: "调整 GLM 5.3 上下文上限" })
  await toggle.click()
  const entry = page.getByRole("textbox", { name: "新的上下文上限" })
  const apply = page.getByRole("button", { name: "应用", exact: true })
  await entry.fill("2M")
  await expect(page.getByText(/不能超过厂商上限/)).toBeVisible()
  await expect(apply).toBeDisabled()
  await entry.fill("128K")
  await apply.click()
  await expect(toggle).toContainText("自定义上限 128K")
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("上下文已用 47%")).toBeVisible()
  await page.reload()
  await expect(page.getByLabel("上下文已用 47%")).toBeVisible()
  await settings(page)
  await toggle.click()
  await page.getByRole("button", { name: "恢复自动" }).click()
  await expect(toggle).toContainText("上限 1M")
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("上下文已用 10%")).toBeVisible()
})

test("新增模型、设为默认、置顶和移除都限定在对应厂商", async ({ page }) => {
  await start(page)
  await settings(page)
  await page.getByRole("button", { name: "自定义网关", exact: true }).click()
  await page.getByLabel("模型 ID", { exact: true }).fill(original.id)
  await page.getByLabel("显示名称", { exact: true }).fill(original.name)
  await page.getByLabel("上下文上限（token）", { exact: true }).fill("256K")
  await page.getByRole("button", { name: "添加", exact: true }).click()
  await page.getByRole("button", { name: "GLM 5.3 设为默认" }).click()
  await page.getByRole("button", { name: "置顶 GLM 5.3" }).click()
  await page.keyboard.press("Escape")
  await expect(tab(page)).toContainText("SiliconFlow")
  await page.getByRole("button", { name: "新建会话" }).click()
  await expect(tab(page)).toContainText("自定义网关")
  await settings(page)
  await page.getByRole("button", { name: "移除 GLM 5.3" }).click()
  await page.keyboard.press("Escape")
  await expect(tab(page)).toContainText("请重新选择模型")
  await page.getByText("旧会话", { exact: true }).click()
  await expect(tab(page)).toContainText(original.name)
  await expect(page.getByLabel("上下文已用 10%")).toBeVisible()
})

test("连接表单单独保存厂商，密钥不写入浏览器存储", async ({ page }) => {
  await start(page)
  await settings(page)
  const key = "mock-value-only-0001"
  let writes = 0
  await page.route("**/api/providers", async (route) => {
    const data = route.request().postDataJSON()
    expect(data.provider).toBe("openrouter")
    expect(data.apiKey).toBe(key)
    writes++
    await route.fulfill({
      json: {
        locked: false,
        providers: providerFixture.map((p) =>
          p.id === "openrouter"
            ? {
                ...p,
                configured: true,
                hasKey: true,
                overridden: true,
                source: "override",
                keyHint: "••••0001",
              }
            : p
        ),
      },
    })
  })
  await page.getByRole("button", { name: "OpenRouter", exact: true }).click()
  const field = page.getByLabel("API Key", { exact: true })
  await field.fill(key)
  await expect(page.getByRole("button", { name: "测试连接" })).toBeDisabled()
  await page.getByRole("button", { name: "保存", exact: true }).click()
  await expect(field).toHaveValue("")
  expect(writes).toBe(1)
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    key
  )
})

test("未配置的厂商不能发送，已有草稿保留到用户换回可用模型", async ({
  page,
}) => {
  await start(page)
  await settings(page)
  await page.getByRole("button", { name: "DeepSeek", exact: true }).click()
  await page.getByLabel("模型 ID", { exact: true }).fill("example-chat")
  await page.getByRole("button", { name: "添加", exact: true }).click()
  await page.keyboard.press("Escape")
  await select(page, "模型", "example chat · DeepSeek")
  const input = page.locator("textarea")
  await input.fill("待发送的内容")
  await expect(
    page.getByRole("button", { name: "Send message" })
  ).toBeDisabled()
  await input.press("Enter")
  await expect(input).toHaveValue("待发送的内容")
  await select(page, "模型", "GLM 5.3 · SiliconFlow")
  await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled()
  await expect(input).toHaveValue("待发送的内容")
})

test.describe("窄屏设置", () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } })
  test("自定义网关和上限输入在手机上可用", async ({ page }) => {
    await start(page)
    await page.getByRole("button", { name: "打开会话列表" }).tap()
    await settings(page)
    await page.getByRole("button", { name: "自定义网关", exact: true }).tap()
    await expect(page.getByLabel("网关名称", { exact: true })).toBeVisible()
    await page.getByLabel("模型 ID", { exact: true }).fill("demo-1")
    await page.getByLabel("上下文上限（token）", { exact: true }).fill("1M")
    await page.getByRole("button", { name: "添加", exact: true }).tap()
    await expect(page.getByText(/自定义上限 1M/)).toBeVisible()
    const dialog = page.getByRole("dialog", { name: "工作台设置" })
    expect(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    ).toBe(true)
  })
})
