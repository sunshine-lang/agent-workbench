import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { mock } from "node:test"
import { expect, test, type Page } from "@playwright/test"
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test"

import { POST } from "../app/api/chat/route"
import { commandApprovalReason } from "../lib/command-policy"
import { siliconflow } from "../lib/siliconflow"
import { WORKSPACE_ROOT } from "../lib/workspace-fs"
import { getTools } from "../tools"

type Action = { toolName: string; input: object }

// Only the model is simulated. Exercise the real chat route, SDK approval
// round trip, file tools and browser using a unique scratch file per test.
async function prepare(page: Page, actions: Action[], mode = "ask") {
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      const ask = prompt.at(-1)?.role === "user"
      return {
        stream: convertArrayToReadableStream([
          ...(ask
            ? actions.map(({ toolName, input }, i) => ({
                type: "tool-call" as const,
                toolCallId: "call-" + i,
                toolName,
                input: JSON.stringify(input),
              }))
            : [
                { type: "text-start" as const, id: "text" },
                { type: "text-delta" as const, id: "text", delta: "流程结束" },
                { type: "text-end" as const, id: "text" },
              ]),
          {
            type: "finish",
            finishReason: {
              unified: ask ? "tool-calls" : "stop",
              raw: undefined,
            },
            usage: {
              inputTokens: {
                total: 10,
                noCache: 10,
                cacheRead: 0,
                cacheWrite: 0,
              },
              outputTokens: { total: 10, text: 10, reasoning: 0 },
            },
          },
        ]),
      }
    },
  })
  mock.method(siliconflow, "chat", () => model)
  await page.route("**/api/**", async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.pathname === "/api/models") {
      return route.fulfill({ json: { configured: true, connected: true } })
    }
    if (url.pathname === "/api/workspace" && req.method() === "GET") {
      return route.fulfill({ json: { files: [] } })
    }
    if (url.pathname !== "/api/chat") return route.abort()
    const request = new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: req.postData(),
    })
    const response = await POST(request)
    await route.fulfill({
      status: response.status,
      contentType: "text/event-stream",
      body: await response.text(),
    })
  })
  await page.addInitScript((permissionMode) => {
    if (sessionStorage.getItem("seeded")) return
    sessionStorage.setItem("seeded", "yes")
    localStorage.setItem(
      "workbench-settings-v1",
      JSON.stringify({
        customModels: [{ id: "mock", name: "Mock" }],
        permissionMode,
      })
    )
    localStorage.setItem(
      "chat-sessions-v1",
      JSON.stringify(
        ["操作会话", "其他会话"].map((title) => ({
          id: title,
          title,
          customTitle: true,
          updatedAt: 1,
          messages: [],
        }))
      )
    )
  }, mode)
  await page.goto("/")
  const prompt = page.locator("textarea")
  await prompt.fill("请处理临时文件")
  await prompt.press("Enter")
  return model
}

test.afterEach(() => mock.restoreAll())

const scratch = () => "approval-" + randomUUID() + ".txt"
const done = (page: Page) =>
  expect(page.getByText("流程结束", { exact: true })).toBeVisible({
    timeout: 10000,
  })

test("新建前显示完整内容，切换会话并刷新后仍须逐项批准", async ({ page }) => {
  const file = scratch()
  const target = path.join(WORKSPACE_ROOT, file)
  try {
    const model = await prepare(page, [
      {
        toolName: "write_file",
        input: { path: file, content: "第一行\n第二行" },
      },
    ])
    const card = page.getByRole("group", { name: "确认写入工作区文件" })
    await expect(card).toContainText("第二行")
    expect(existsSync(target)).toBe(false)
    await page.getByText("其他会话", { exact: true }).click()
    await expect(card).toHaveCount(0)
    await page.getByText("操作会话", { exact: true }).click()
    await expect(card).toContainText(file)
    await page.reload()
    await expect(card).toBeVisible()
    expect(existsSync(target)).toBe(false)
    await page.getByRole("button", { name: "允许写入" }).click()
    await done(page)
    expect(await readFile(target, "utf8")).toBe("第一行\n第二行")
    expect(model.doStreamCalls).toHaveLength(2)
  } finally {
    await rm(target, { force: true })
  }
})

test("拒绝覆盖后保留原文，拒绝结果传回模型", async ({ page }) => {
  const file = scratch()
  const target = path.join(WORKSPACE_ROOT, file)
  await writeFile(target, "原文", { flag: "wx" })
  try {
    const model = await prepare(page, [
      { toolName: "write_file", input: { path: file, content: "新内容" } },
    ])
    await expect(page.getByText("新内容", { exact: true })).toBeVisible()
    expect(await readFile(target, "utf8")).toBe("原文")
    await page.getByRole("button", { name: "拒绝" }).click()
    await done(page)
    expect(await readFile(target, "utf8")).toBe("原文")
    await expect(page.getByText("已拒绝写入 " + file)).toBeVisible()
    expect(JSON.stringify(model.doStreamCalls.at(-1)?.prompt)).toContain(
      "execution-denied"
    )
  } finally {
    await rm(target, { force: true })
  }
})

test("同一轮局部编辑和删除分开审批，允许修改、拒绝删除", async ({ page }) => {
  const file = scratch()
  const target = path.join(WORKSPACE_ROOT, file)
  await writeFile(target, "以前的文字", { flag: "wx" })
  try {
    await prepare(page, [
      {
        toolName: "edit_file",
        input: { path: file, edits: [{ oldText: "以前", newText: "现在" }] },
      },
      { toolName: "delete_file", input: { path: file, reason: "清理草稿" } },
    ])
    const card = page.getByRole("group", { name: "确认修改工作区文件" })
    await expect(card).toContainText("以前")
    await expect(card).toContainText("现在")
    expect(await readFile(target, "utf8")).toBe("以前的文字")
    await card.getByRole("button", { name: "允许修改" }).click()
    await expect(page.getByText("清理草稿")).toBeVisible()
    await page.getByRole("button", { name: "拒绝" }).click()
    await done(page)
    expect(await readFile(target, "utf8")).toBe("现在的文字")
    await expect(page.getByText("已拒绝删除 " + file)).toBeVisible()
  } finally {
    await rm(target, { force: true })
  }
})

test("明确确认删除前，文件仍然存在", async ({ page }) => {
  const file = scratch()
  const target = path.join(WORKSPACE_ROOT, file)
  await writeFile(target, "临时", { flag: "wx" })
  try {
    await prepare(page, [{ toolName: "delete_file", input: { path: file } }])
    const card = page.getByRole("group", { name: "确认删除工作区文件或目录" })
    await expect(card).toContainText("无法自动恢复")
    await expect(card).toContainText(file)
    expect(existsSync(target)).toBe(true)
    await card.getByRole("button", { name: "确认删除" }).click()
    await done(page)
    expect(existsSync(target)).toBe(false)
  } finally {
    await rm(target, { force: true })
  }
})

test("计划模式禁用文件变更，普通本地命令在请求批准时也要确认", () => {
  const tools = getTools("mock", true, "ask")
  expect(tools).toHaveProperty("read_file")
  for (const name of [
    "write_file",
    "edit_file",
    "delete_file",
    "run_command",
  ]) {
    expect(tools).not.toHaveProperty(name)
  }
  expect(commandApprovalReason("echo hi", "ask")).toBeTruthy()
  expect(commandApprovalReason("echo hi", "assist")).toBeNull()
})

test("拒绝局部修改不会写回，审批时不能误发新消息", async ({ page }) => {
  const file = scratch()
  const target = path.join(WORKSPACE_ROOT, file)
  await writeFile(target, "原句", { flag: "wx" })
  try {
    await prepare(page, [
      {
        toolName: "edit_file",
        input: {
          path: file,
          edits: [{ oldText: "原句", newText: "改句" }],
        },
      },
    ])
    const card = page.getByRole("group", { name: "确认修改工作区文件" })
    await expect(card).toContainText("原句")
    await page.locator("textarea").fill("下一句")
    await expect(page.getByLabel("Send message")).toBeDisabled()
    await card.getByRole("button", { name: "拒绝" }).click()
    await done(page)
    await expect(page.locator("textarea")).toHaveValue("下一句")
    expect(await readFile(target, "utf8")).toBe("原句")
  } finally {
    await rm(target, { force: true })
  }
})

test("请求批准下可直接读取，命令需要单独确认", async ({ page }) => {
  const file = scratch()
  const target = path.join(WORKSPACE_ROOT, file)
  await writeFile(target, "可直接读取的样例", { flag: "wx" })
  try {
    const model = await prepare(page, [
      { toolName: "read_file", input: { path: file } },
      { toolName: "run_command", input: { command: "echo hi" } },
    ])
    const card = page.getByRole("group", { name: "确认在工作区执行命令" })
    await expect(card).toContainText("echo hi")
    await card.getByRole("button", { name: "拒绝" }).click()
    await done(page)
    const prompt = JSON.stringify(model.doStreamCalls.at(-1)?.prompt)
    expect(prompt).toContain("可直接读取的样例")
    expect(prompt).toContain("用户拒绝")
  } finally {
    await rm(target, { force: true })
  }
})

test("另一会话切换权限后，已发出的文件和命令请求仍需确认", async ({ page }) => {
  const file = scratch()
  const target = path.join(WORKSPACE_ROOT, file)
  try {
    const model = await prepare(page, [
      { toolName: "write_file", input: { path: file, content: "草稿" } },
      { toolName: "run_command", input: { command: "echo hi" } },
    ])
    const write = page.getByRole("group", { name: "确认写入工作区文件" })
    await expect(write).toBeVisible()
    await page.getByText("其他会话", { exact: true }).click()
    await page.getByLabel("切换执行权限模式").click()
    await page.getByRole("menuitemradio", { name: /帮我批准/ }).click()
    await page.getByText("操作会话", { exact: true }).click()
    await write.getByRole("button", { name: "拒绝" }).click()
    const command = page.getByRole("group", { name: "确认在工作区执行命令" })
    await expect(command).toContainText("echo hi")
    await command.getByRole("button", { name: "拒绝" }).click()
    await done(page)
    expect(existsSync(target)).toBe(false)
    const prompt = JSON.stringify(model.doStreamCalls.at(-1)?.prompt)
    expect(prompt).toContain("execution-denied")
    expect(prompt).toContain("用户拒绝")
  } finally {
    await rm(target, { force: true })
  }
})

for (const mode of ["assist", "full"]) {
  test(`${mode} 模式维持直接写入`, async ({ page }) => {
    const file = scratch()
    const target = path.join(WORKSPACE_ROOT, file)
    try {
      await prepare(
        page,
        [{ toolName: "write_file", input: { path: file, content: mode } }],
        mode
      )
      await done(page)
      expect(await readFile(target, "utf8")).toBe(mode)
    } finally {
      await rm(target, { force: true })
    }
  })
}
