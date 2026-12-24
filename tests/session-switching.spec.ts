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

test.beforeEach(async ({ page }, testInfo) => {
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

  await page.addInitScript((longChat) => {
    localStorage.setItem(
      "workbench-settings-v1",
      JSON.stringify({
        customModels: [{ id: "mock", name: "Mock" }],
      })
    )
    if (!sessionStorage.getItem("seeded")) {
      sessionStorage.setItem("seeded", "yes")
      localStorage.setItem(
        "chat-sessions-v1",
        JSON.stringify(
          ["A", "B"].map((id) => ({
            id,
            title: "会话" + id,
            customTitle: true,
            updatedAt: 1,
            messages: longChat && id === "A"
              ? Array.from({ length: 75 }, (_, index) => ({
                  id: "history-" + index,
                  role: index % 2 ? "assistant" : "user",
                  parts: [{ type: "text", text: "历史记录 " + index }],
                }))
              : [],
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
  }, testInfo.tags.includes("@long"))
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
  const storage = await page.context().storageState({ indexedDB: true })
  expect(JSON.stringify(storage.origins)).not.toMatch(/草稿A|only A|local.txt|a\.md/)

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

async function openLongChat(page: Page) {
  const viewport = page.getByRole("region", { name: "Messages" })
  const items = viewport.locator("[data-message-id]")
  await expect(items).toHaveCount(30)
  await expect(items.first()).toHaveAttribute("data-message-id", "history-45")
  await expect(items.last()).toBeInViewport()
  return { viewport, items }
}

test("上翻分批补齐旧消息，保留之前的阅读位置", { tag: "@long" }, async ({ page }) => {
  const { viewport, items } = await openLongChat(page)
  for (const [index, count] of [
    [45, 60],
    [15, 75],
  ]) {
    const anchor = viewport.locator('[data-message-id="history-' + index + '"]')
    const topAtStart = await anchor.evaluate((node) => {
      const region = node.closest('[role="region"]')!
      return node.getBoundingClientRect().top + region.scrollTop
    })
    await viewport.hover()
    await page.mouse.wheel(0, -20000)
    await expect(items).toHaveCount(count)
    await expect(anchor).toBeInViewport()
    await expect
      .poll(async () => Math.abs((await anchor.boundingBox())!.y - topAtStart))
      .toBeLessThan(3)
  }
  await expect(items.first()).toHaveAttribute("data-message-id", "history-0")
  await expect(
    page.getByRole("button", { name: /查看更早的消息/ })
  ).toHaveCount(0)
})

test("只显示最近 30 条时发送完整历史，读旧消息时新回答不抢位置", { tag: "@long" }, async ({
  page,
}) => {
  const { viewport, items } = await openLongChat(page)
  await composer(page).fill("继续")
  await composer(page).press("Enter")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => window.sent[0].messages)).toHaveLength(76)
  await page.evaluate(() => window.deltas.get("A")!("\n\n长回答".repeat(35)))
  await expect(
    viewport.getByText("长回答", { exact: true }).last()
  ).toBeInViewport()
  await viewport.hover()
  await page.mouse.wheel(0, -400)
  const jump = page.getByRole("button", { name: "Scroll to end" })
  await expect(jump).toHaveAttribute("data-active", "true")
  const scrollTop = () => viewport.evaluate((el) => el.scrollTop)
  const before = await scrollTop()
  await page.evaluate(() => window.deltas.get("A")!("\n\n另一段".repeat(20)))
  await expect(viewport.getByText("另一段", { exact: true })).toHaveCount(20)
  await finish(page, "A")
  await expect(items.last()).toContainText("已完成")
  expect(Math.abs((await scrollTop()) - before)).toBeLessThan(3)
  await jump.click()
  await expect(
    viewport.getByText("另一段已完成", { exact: true })
  ).toBeInViewport()
  await page.reload()
  await expect(items).toHaveCount(30)
  await expect(items.last()).toContainText("已完成")
})

test("切走再回来编辑更早的问题，仍能看到替换后的消息", { tag: "@long" }, async ({ page }) => {
  const { viewport, items } = await openLongChat(page)
  await viewport.hover()
  await page.mouse.wheel(0, -20000)
  await expect(items).toHaveCount(60)
  const target = viewport.locator('[data-message-id="history-22"]')
  await target.hover()
  await target.getByLabel("编辑", { exact: true }).click()
  await composer(page).fill("修改历史问题")
  await select(page, "会话B")
  await select(page, "会话A")
  await expect(items).toHaveCount(30)
  await expect(composer(page)).toHaveValue("修改历史问题")
  await composer(page).press("Enter")
  await expect(page.getByText("A回答中", { exact: true })).toBeVisible()
  await expect(
    viewport.getByText("修改历史问题", { exact: true })
  ).toBeVisible()
  expect(await page.evaluate(() => window.sent[0].messages)).toHaveLength(23)
  await finish(page, "A")
  await expect(items.last()).toContainText("已完成")
})
