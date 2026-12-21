import { expect, test, type Page } from "@playwright/test"

const sample = (id: string, text: string) => ({
  id,
  title: "项目" + id,
  customTitle: true,
  updatedAt: 1,
  messages: [{ id: "m-" + id, role: "user", parts: [{ type: "text", text }] }],
})
const original = sample("甲", "周五发布")

test.beforeEach(async ({ context }) => {
  await context.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === "/api/models")
      return route.fulfill({ json: { configured: true, connected: true } })
    if (path === "/api/workspace") return route.fulfill({ json: { files: [] } })
    return route.abort()
  })
})

async function start(page: Page, json = JSON.stringify([original])) {
  await page.addInitScript((seed) => {
    if (sessionStorage.getItem("seeded")) return
    sessionStorage.setItem("seeded", "yes")
    localStorage.setItem(
      "workbench-settings-v1",
      JSON.stringify({
        customModels: [{ id: "mock", name: "Mock" }],
      })
    )
    localStorage.setItem("chat-sessions-v1", seed)
  }, json)
  await page.goto("/")
}

async function settings(page: Page) {
  await page.getByRole("button", { name: /本地工作台/ }).click()
  await page.getByRole("button", { name: "外观与数据" }).click()
}
async function backup(page: Page, button = "备份全部会话 (JSON)") {
  const download = page.waitForEvent("download")
  await page.getByRole("button", { name: button }).click()
  const stream = await (await download).createReadStream()
  return (await stream.toArray()).join("")
}
async function choose(page: Page, data: unknown) {
  await page.getByLabel("选择会话备份文件").setInputFiles({
    name: "history.json",
    mimeType: "application/json",
    buffer: Buffer.from(typeof data === "string" ? data : JSON.stringify(data)),
  })
}
async function restore(page: Page, data: unknown) {
  await choose(page, data)
  await expect(page.getByText(/备份里有 \d+ 个会话/)).toBeVisible({
    timeout: 9000,
  })
  await page.getByRole("button", { name: "确认恢复" }).click()
  await expect(page.getByText("已保存到此浏览器")).toBeVisible()
}
async function rename(page: Page, title: string) {
  await page.getByText("项目甲", { exact: true }).dblclick()
  const field = page.getByLabel("会话标题")
  await field.fill(title)
  await field.press("Enter")
  await expect(page.getByText(title, { exact: true })).toBeVisible()
}

test("首次迁移保留内容和置顶，备份不包含草稿，清空后能从文件恢复", async ({
  page,
}) => {
  await start(
    page,
    JSON.stringify([{ ...original, pinned: true }, sample("乙", "周一验收")])
  )
  await expect(page.getByText("周五发布")).toBeVisible()
  await expect(page.getByText("已置顶", { exact: true })).toBeVisible()
  expect(
    await page.evaluate(() => localStorage.getItem("chat-sessions-v1"))
  ).toBeNull()
  await page.locator("textarea").fill("别把这句未发送的草稿导出")
  await settings(page)
  const data = await backup(page)
  expect(data).not.toContain("未发送的草稿")
  expect(data).not.toContain('"draft"')
  expect(JSON.parse(data)).toHaveLength(2)
  const reordered = JSON.parse(data)
  reordered[0].messages = [
    { parts: original.messages[0].parts, role: "user", id: "m-甲" },
  ]
  await restore(page, reordered)
  await expect(page.getByText(/没有重复导入/)).toBeVisible()
  await page.getByRole("button", { name: "清空全部历史会话" }).click()
  await page.getByRole("button", { name: "确认清空" }).click()
  await expect(page.getByText("项目甲")).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("新对话", { exact: true })).toBeVisible()
  await settings(page)
  await restore(page, data)
  await expect(page.getByText("已恢复 2 个会话。")).toBeVisible()
  await page.reload()
  await expect(page.getByText("周五发布")).toBeVisible()
  await page.getByText("项目乙").click()
  await expect(page.getByText("周一验收")).toBeVisible()
})

test("导入前预览，取消、损坏文件及重复导入不影响已有记录", async ({ page }) => {
  await start(page)
  await settings(page)
  await choose(page, [sample("乙", "不导入")])
  await page.getByRole("button", { name: "取消", exact: true }).click()
  for (const file of [
    "{broken",
    [sample("乙", "不导入"), { id: "bad" }],
    [
      {
        ...original,
        messages: [
          { id: "bad", role: "user", parts: [{ type: "text", text: {} }] },
        ],
      },
    ],
  ]) {
    await choose(page, file)
    await expect(page.getByText(/无法读取备份/)).toBeVisible()
    await expect(page.getByRole("button", { name: "确认恢复" })).toHaveCount(0)
  }
  const older = sample("甲", "周一发布")
  await restore(page, [older])
  await restore(page, [older])
  await expect(page.getByText(/没有重复导入/)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByText("项目乙", { exact: true })).toHaveCount(0)
  await expect(page.getByText("周五发布")).toBeVisible()
  await page.getByText("项目甲（备份）", { exact: true }).click()
  await expect(page.getByText("周一发布")).toBeVisible()
})

test("备份里待执行的命令不会执行，已完成的文件操作仍能查看", async ({
  page,
}) => {
  const requests: string[] = []
  page.on("request", (req) => {
    if (req.method() === "POST") requests.push(req.url())
  })
  await start(page)
  await settings(page)
  const s = sample("乙", "保存笔记")
  await restore(page, [
    {
      ...s,
      messages: [
        ...s.messages,
        {
          id: "bot",
          role: "assistant",
          parts: [
            {
              type: "tool-write_file",
              toolCallId: "w",
              state: "output-available",
              input: { path: "memo.txt", content: "记事" },
              output: {
                path: "memo.txt",
                action: "created",
                lines: 1,
                size: 6,
              },
            },
            {
              type: "tool-run_command",
              toolCallId: "c",
              state: "input-available",
              input: { command: "echo sample" },
            },
          ],
        },
      ],
    },
  ])
  await page.reload()
  await expect(page.getByText(/已跳过备份中未完成的操作/)).toBeVisible()
  await expect(page.getByText(/已新建 memo.txt/)).toBeVisible()
  expect(requests.filter((url) => url.includes("/api/"))).toEqual([])
})

test("迁移中途写入失败保留原始数据，可以下载和重试", async ({ page }) => {
  await page.addInitScript(() => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      if (
        this.name === "sessions" &&
        args[0].id === "乙" &&
        !sessionStorage.getItem("canWrite")
      )
        throw new DOMException("模拟空间不足", "QuotaExceededError")
      return add.apply(this, args)
    }
  })
  const seed = JSON.stringify([original, sample("乙", "另一段对话")])
  await start(page, seed)
  await expect(page.getByText("暂时无法读取聊天记录")).toBeVisible()
  expect(
    await page.evaluate(() => localStorage.getItem("chat-sessions-v1"))
  ).toBe(seed)
  expect(await backup(page, "下载原始记录")).toBe(seed)
  await page.evaluate(() => sessionStorage.setItem("canWrite", "yes"))
  await page.getByRole("button", { name: "重试读取" }).click()
  await expect(page.getByText("项目乙")).toBeVisible()
  await page.reload()
  await expect(page.getByText("周五发布")).toBeVisible()
})

test("保存失败时保留最新编辑、可下载备份，重试后刷新不丢失", async ({
  page,
}) => {
  await start(page)
  await expect(page.getByText("项目甲")).toBeVisible()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "sessions" && !sessionStorage.getItem("canWrite"))
        throw new DOMException("模拟空间不足", "QuotaExceededError")
      return put.apply(this, args)
    }
  })
  await rename(page, "改名结果")
  await expect(page.getByText("最新聊天记录未保存")).toBeVisible()
  expect(JSON.parse(await backup(page, "下载备份"))[0].title).toBe("改名结果")
  await page.evaluate(() => sessionStorage.setItem("canWrite", "yes"))
  await page.getByRole("button", { name: "重试保存" }).click()
  await expect(page.getByText("最新聊天记录未保存")).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("改名结果")).toBeVisible()
})

test("同一会话在第二个标签页被修改时，旧标签不能覆盖新记录", async ({
  page,
  context,
}) => {
  await start(page)
  await expect(page.getByText("项目甲")).toBeVisible()
  const second = await context.newPage()
  await second.goto("/")
  await rename(second, "新标题")
  await settings(second)
  await expect(second.getByText("已保存到此浏览器")).toBeVisible()
  await rename(page, "旧标签的内容")
  await expect(page.getByText(/其他标签页改过这段对话/)).toBeVisible()
  await second.reload()
  await expect(second.getByText("新标题")).toBeVisible()
})

test("超过旧存储容量的历史可以保存和重新打开", async ({ page }) => {
  await start(page)
  await settings(page)
  const s = sample("长", "旧消息")
  s.messages = Array.from({ length: 36 }, (_, i) => ({
    id: "line-" + i,
    role: "user",
    parts: [
      { type: "text", text: i === 0 ? "大".repeat(5_500_000) : "消息" + i },
    ],
  }))
  await restore(page, [s])
  await page.reload()
  await expect(page.getByText("消息35", { exact: true })).toBeVisible()
  expect(
    await page.evaluate(() => localStorage.getItem("chat-sessions-v1"))
  ).toBeNull()
})

test("写入失败时不提交半份备份，原内容仍可在另一标签页读取", async ({
  page,
  context,
}) => {
  await start(page)
  await settings(page)
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "sessions" && args[0].id === "丙")
        throw new DOMException("测试写入中断", "QuotaExceededError")
      return put.apply(this, args)
    }
  })
  await choose(page, [sample("乙", "第一条"), sample("丙", "第二条")])
  await page.getByRole("button", { name: "确认恢复" }).click()
  await expect(page.getByText("未保存，请先备份")).toBeVisible()
  const other = await context.newPage()
  await other.goto("/")
  await expect(other.getByText("项目甲")).toBeVisible()
  await expect(other.getByText("项目乙")).toHaveCount(0)
  await expect(other.getByText("项目丙")).toHaveCount(0)
})

test("只写改动的会话，其他标签页可以更新不同会话", async ({
  page,
  context,
}) => {
  await start(page, JSON.stringify([original, sample("乙", "另一条")]))
  await expect(page.getByText("项目甲")).toBeVisible()
  const other = await context.newPage()
  await other.goto("/")
  await other.getByText("项目乙").dblclick()
  await other.getByLabel("会话标题").fill("新版乙")
  await other.getByLabel("会话标题").press("Enter")
  await settings(other)
  await expect(other.getByText("已保存到此浏览器")).toBeVisible()
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === "sessions" && args[0].id !== "甲")
        throw new Error("不应重写其他会话")
      return put.apply(this, args)
    }
  })
  await rename(page, "新版甲")
  await settings(page)
  await expect(page.getByText("已保存到此浏览器")).toBeVisible()
  await page.reload()
  await expect(page.getByText("新版甲")).toBeVisible()
  await expect(page.getByText("新版乙")).toBeVisible()
})
