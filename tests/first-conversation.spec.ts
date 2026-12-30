import { expect, test } from "@playwright/test"

test("未添加模型时提示去设置，发送被拦住，也不请求聊天接口", async ({
  page,
}) => {
  let chatCalls = 0
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/api/chat") {
      chatCalls += 1
      return route.abort()
    }
    if (path === "/api/models") {
      return route.fulfill({
        json: { configured: false, connected: false, providers: [] },
      })
    }
    if (path === "/api/workspace") return route.fulfill({ json: { files: [] } })
    return route.abort()
  })

  await page.addInitScript(() => {
    localStorage.setItem(
      "workbench-settings-v1",
      JSON.stringify({ customModels: [] })
    )
  })

  await page.goto("/")

  await expect(
    page.getByText("在设置的「模型与 API」中添加或选择一个模型。")
  ).toBeVisible()
  await expect(page.getByRole("button", { name: /^模型 / })).toContainText(
    "未添加模型"
  )
  await expect(page.locator("textarea")).toHaveAttribute(
    "placeholder",
    "请先在设置的「模型与 API」中添加一个模型"
  )

  await page.locator("textarea").fill("用一句话介绍你自己。")
  await expect(page.getByLabel("Send message")).toBeDisabled()
  await page.locator("textarea").press("Enter")
  expect(chatCalls).toBe(0)

  await page.getByRole("button", { name: "查看工作区文件" }).click()
  await expect(page.getByRole("button", { name: "模型与 API" })).toBeVisible()
  expect(chatCalls).toBe(0)
})
