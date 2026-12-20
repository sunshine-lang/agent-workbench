import { expect, test, type Page } from "@playwright/test"

declare global {
  interface Window {
    replies: Map<string, () => void>
    deltas: Map<string, (text: string) => void>
    finishReading: () => void
    sent: {
      id: string
      messages: { role: string }[]
      contextFiles?: string[]
      uploadedFiles?: { name: string }[]
    }[]
  }
}

const composer = (page: Page) => page.locator("textarea")
const select = (page: Page, name: string) =>
  page.getByText(name, { exact: true }).first().click()
const finish = (page: Page, id: string) =>
  page.evaluate((id) => window.replies.get(id)!(), id)

test.beforeEach(async ({ page }) => {
  // Keep all tests offline, including any unexpected tool requests.
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === "/api/models") {
      return route.fulfill({ json: { configured: true, connected: true } })
    }
    if (url.pathname === "/api/workspace") {
      const file = { type: "file", name: "a.md", path: "a.md" }
      return route.fulfill({
        json: url.searchParams.has("path")
          ? { ...file, content: "sample" }
          : { files: [file] },
      })
    }
    return route.abort()
  })

  await page.addInitScript(() => {
    localStorage.setItem(
      "workbench-settings-v1",
      JSON.stringify({
        customModels: [{ id: "mock", name: "Mock" }],
      })
    )
    if (!localStorage.getItem("chat-sessions-v1")) {
      localStorage.setItem(
        "chat-sessions-v1",
        JSON.stringify(
          ["A", "B"].map((id) => ({
            id,
            title: "会话" + id,
            customTitle: true,
            updatedAt: 1,
            messages: [],
          }))
        )
      )
    }

    // Send one real UI stream chunk now and let each test finish it independently.
    window.sent = []
    window.replies = new Map()
    window.deltas = new Map()
    const original = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const request = new Request(input, init)
      if (new URL(request.url).pathname !== "/api/chat")
        return original(request)
      const body = await request.json()
      window.sent.push(body)
      const id = body.id
      const stream = new ReadableStream({
        start(controller) {
          const emit = (part: object) =>
            controller.enqueue(
              new TextEncoder().encode("data: " + JSON.stringify(part) + "\n\n")
            )
          emit({ type: "start", messageId: crypto.randomUUID() })
          emit({ type: "text-start", id })
          emit({ type: "text-delta", id, delta: id + "回答中" })
          window.deltas.set(id, (delta) =>
            emit({ type: "text-delta", id, delta })
          )
          window.replies.set(id, () => {
            emit({ type: "text-delta", id, delta: "已完成" })
            emit({ type: "text-end", id })
            emit({ type: "finish" })
            controller.close()
            window.deltas.delete(id)
            window.replies.delete(id)
          })
          request.signal.addEventListener("abort", () => {
            window.deltas.delete(id)
            if (window.replies.delete(id))
              controller.error(request.signal.reason)
          })
        },
      })
      return new Response(stream, {
        headers: { "Content-Type": "text/event-stream" },
      })
    }
  })
  await page.goto("/")
  await expect(composer(page)).toBeVisible()
})

test("切换会话保留草稿，工作区引用和本地附件只发到原会话", async ({ page }) => {
  await composer(page).fill("草稿A @a")
  await page.getByRole("button", { name: "a.md", exact: true }).click()
  await page.locator('input[type="file"]').setInputFiles({
    name: "local.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("only A"),
  })
  await expect(page.getByLabel("移除 local.txt")).toBeVisible()
  await select(page, "会话B")
  await expect(composer(page)).toHaveValue("")
  await expect(page.getByLabel(/^移除 /)).toHaveCount(0)
  await composer(page).fill("消息B")
  await composer(page).press("Enter")
  await expect(page.getByText("B回答中", { exact: true })).toBeVisible()
  await finish(page, "B")
  await expect(page.getByText("B回答中已完成", { exact: true })).toBeVisible()
  const [sentB] = await page.evaluate(() => window.sent)
  expect(sentB.id).toBe("B")
  expect(sentB.contextFiles).toBeUndefined()
  expect(sentB.uploadedFiles).toBeUndefined()
  expect(
    await page.evaluate(() => localStorage.getItem("chat-sessions-v1"))
  ).not.toMatch(/草稿A|only A|local.txt|a\.md/)

  await select(page, "会话A")
  await expect(composer(page)).toHaveValue("草稿A ")
  await expect(page.getByLabel("移除 a.md")).toBeVisible()
  await expect(page.getByLabel("移除 local.txt")).toBeVisible()
  await composer(page).press("Enter")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.sent[1])).toMatchObject({
    id: "A",
    contextFiles: ["a.md"],
    uploadedFiles: [{ name: "local.txt", content: "only A" }],
  })
  await finish(page, "A")
  await expect(composer(page)).toHaveValue("")
  await expect(page.getByLabel(/^移除 /)).toHaveCount(0)
})

test("两个回答同时生成，切换会话后分别完成并写回正确的会话", async ({
  page,
}) => {
  for (const id of ["A", "B"]) {
    await select(page, "会话" + id)
    await composer(page).fill("提问" + id)
    await composer(page).press("Enter")
    await expect(page.getByText(id + "回答中", { exact: true })).toBeVisible()
  }
  await expect(page.getByLabel("正在生成", { exact: true })).toHaveCount(2)
  await select(page, "会话A")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  await expect(page.getByText("B回答中", { exact: true })).toHaveCount(0)
  await finish(page, "B")
  await expect(page.getByLabel("正在生成", { exact: true })).toHaveCount(1)
  await select(page, "会话B")
  await expect(page.getByText("B回答中已完成", { exact: true })).toBeVisible()
  await finish(page, "A")
  await expect(page.getByLabel("正在生成", { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("A回答中已完成", { exact: true })).toBeVisible()
  await select(page, "会话B")
  await expect(page.getByText("B回答中已完成", { exact: true })).toBeVisible()
  await expect(page.getByText("A回答中已完成", { exact: true })).toHaveCount(0)
})

test("未发送的对话可以新建会话，删除草稿后不会影响其他会话", async ({
  page,
}) => {
  await composer(page).fill("未发送")
  await page.getByRole("button", { name: "新建会话" }).click()
  await expect(composer(page)).toHaveValue("")
  await composer(page).fill("新对话的草稿")
  await select(page, "会话A")
  await expect(composer(page)).toHaveValue("未发送")
  await page
    .locator("li")
    .filter({ hasText: "会话A" })
    .getByLabel("会话操作")
    .click()
  await page.getByRole("menuitem", { name: "删除" }).click()
  await expect(page.getByText("会话A", { exact: true })).toHaveCount(0)
  await expect(composer(page)).toHaveValue("新对话的草稿")
})

test("删除后台会话和手动停止只中止对应的回答", async ({ page }) => {
  await composer(page).fill("任务A")
  await composer(page).press("Enter")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  await select(page, "会话B")
  await composer(page).fill("任务B")
  await composer(page).press("Enter")
  await expect(page.getByText("B回答中", { exact: true })).toBeVisible()
  await page
    .locator("li")
    .filter({ hasText: "会话A" })
    .getByLabel("会话操作")
    .click()
  await page.getByRole("menuitem", { name: "删除" }).click()
  const pending = () => page.evaluate(() => Array.from(window.replies.keys()))
  await expect.poll(pending).toEqual(["B"])
  await page.getByLabel("Stop generating").click()
  await expect.poll(pending).toEqual([])
  await expect(page.getByLabel("正在生成", { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("会话B", { exact: true })).toBeVisible()
  await expect(page.getByText("会话A", { exact: true })).toHaveCount(0)
})

test("编辑旧消息时切走，回来仍然替换原消息", async ({ page }) => {
  await composer(page).fill("原问题")
  await composer(page).press("Enter")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  await finish(page, "A")
  await page.getByLabel("编辑", { exact: true }).click()
  await composer(page).fill("修改后的问题")
  await select(page, "会话B")
  await composer(page).fill("B的草稿")
  await select(page, "会话A")
  await expect(composer(page)).toHaveValue("修改后的问题")
  await composer(page).press("Enter")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.sent[1].messages)).toHaveLength(1)
  await finish(page, "A")
  await select(page, "会话B")
  await expect(composer(page)).toHaveValue("B的草稿")
})

test("切换会话时尚未读完的附件只进入原草稿", async ({ page }) => {
  await page.evaluate(() => {
    const read = FileReader.prototype.readAsText
    FileReader.prototype.readAsText = function (file, encoding) {
      window.finishReading = () => read.call(this, file, encoding)
    }
  })
  await composer(page).fill("等文件读完")
  await page.locator('input[type="file"]').setInputFiles({
    name: "delayed.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("A"),
  })
  await expect(page.getByLabel("Send message")).toBeDisabled()
  await select(page, "会话B")
  await expect(page.getByText("草稿", { exact: true })).toBeVisible()
  await page.evaluate(() => window.finishReading())
  await composer(page).fill("B的文字")
  await expect(page.getByLabel("移除 delayed.txt")).toHaveCount(0)
  await select(page, "会话A")
  await expect(page.getByLabel("移除 delayed.txt")).toBeVisible()
  await expect(page.getByLabel("Send message")).toBeEnabled()
  await expect(composer(page)).toHaveValue("等文件读完")
})

test("分段返回的代码和表格在生成中、完成后都能正常显示", async ({ page }) => {
  await composer(page).fill("代码示例")
  await composer(page).press("Enter")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  await page.evaluate(() => window.deltas.get("A")!("\n\n```js\nconst sum = 1"))
  const code = page
    .getByRole("region", { name: "Messages" })
    .locator('[data-slot="code-block"]')
  await expect(code).toContainText("const sum = 1")
  await page.evaluate(() =>
    window.deltas.get("A")!(" + 2\n```\n\n|结果|\n|---|\n|3|\n\n")
  )
  await expect(code).toContainText("const sum = 1 + 2")
  await expect(page.getByRole("cell", { name: "3" })).toBeVisible()
  await finish(page, "A")
  await expect(page.getByText("已完成", { exact: true })).toBeVisible()
  await expect(code).toHaveCount(1)
  await expect(code).toContainText("const sum = 1 + 2")
  await expect(code.getByRole("button", { name: "Copy" })).toBeVisible()
  await expect(page.getByRole("cell", { name: "3" })).toBeVisible()
})
