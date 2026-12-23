import { test, expect } from "@playwright/test"
import { mock } from "node:test"
import { mkdtemp, readFile, unlink, rmdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { GET as getProviders, PUT, DELETE } from "../app/api/providers/route"
import { GET as list } from "../app/api/models/route"
import { POST as chat } from "../app/api/chat/route"
import { PROVIDER_IDS, modelKey, type ProviderId } from "../lib/provider-types"
import { PROVIDERS } from "../lib/providers"
import { clearProviderWindows } from "../lib/provider-models"
import { parseWindow, effectiveWindow, getModelProfile } from "../lib/models"

const origin = "http://127.0.0.1:3221"
const config = (body: unknown, method = "PUT", source = origin) =>
  new Request(origin + "/api/providers", {
    method,
    headers: { Origin: source, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
const request = (provider: string, model: string, options = {}) =>
  new Request(origin + "/api/chat", {
    method: "POST",
    body: JSON.stringify({
      model,
      provider,
      messages: [
        { id: "1", role: "user", parts: [{ type: "text", text: "你好" }] },
      ],
      ...options,
    }),
  })
const apiKey = (id: ProviderId) => "fake-test-token-for-" + id
const envNames = [
  "WORKBENCH_LOCK_PROVIDERS",
  "CUSTOM_OPENAI_NAME",
  "CUSTOM_OPENAI_THINKING_STYLE",
  ...PROVIDER_IDS.flatMap((id) => [PROVIDERS[id].keyEnv, PROVIDERS[id].urlEnv]),
]
let root: string
let previous: Map<string, string | undefined>

test.beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "workbench-test-providers-"))
  previous = new Map(envNames.map((name) => [name, process.env[name]]))
  for (const name of envNames) delete process.env[name]
  mock.method(process, "cwd", () => root)
  for (const id of PROVIDER_IDS) {
    clearProviderWindows(id)
    if (id !== "custom") process.env[PROVIDERS[id].keyEnv] = apiKey(id)
  }
})
test.afterEach(async () => {
  mock.restoreAll()
  for (const [name, value] of previous) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  const dir = path.join(root, ".agent-workbench")
  await unlink(path.join(dir, "providers.local.json")).catch(() => {})
  await rmdir(dir).catch(() => {})
  await rmdir(root)
})

test("配置按厂商隔离，留空保留，换站要新密钥，恢复只影响当前厂商", async () => {
  const key = "demo-secret-one-1234"
  const baseURL = "https://my.example.com/v1/"
  const source = await getProviders().text()
  expect(source).not.toContain(apiKey("openai"))
  expect(source).toContain("OpenRouter")
  const saved = await PUT(
    config({ provider: "custom", baseURL, name: "测试网关", apiKey: key })
  )
  expect(saved.status).toBe(200)
  expect(await saved.text()).not.toContain(key)
  const file = path.join(root, ".agent-workbench", "providers.local.json")
  expect(await readFile(file, "utf8")).not.toContain(apiKey("openai"))
  expect(
    (
      await PUT(
        config({ provider: "custom", baseURL, apiKey: "", name: "本地模型" })
      )
    ).status
  ).toBe(200)
  expect(JSON.parse(await readFile(file, "utf8")).custom.apiKey).toBe(key)
  expect(
    (
      await PUT(
        config({
          provider: "custom",
          baseURL: "https://another.example.com/v1",
        })
      )
    ).status
  ).toBe(400)
  expect(
    (
      await PUT(
        config({
          provider: "openai",
          baseURL: "https://another.example.com/v1",
        })
      )
    ).status
  ).toBe(400)
  expect(
    (await PUT(config({ provider: "openai", apiKey: "second-example-only" })))
      .status
  ).toBe(200)
  expect((await DELETE(config({ provider: "custom" }, "DELETE"))).status).toBe(
    200
  )
  const fileData = JSON.parse(await readFile(file, "utf8"))
  expect(fileData.custom).toBeUndefined()
  expect(fileData.openai.apiKey).toBe("second-example-only")
  expect((await DELETE(config({ provider: "openai" }, "DELETE"))).status).toBe(
    200
  )
  const catalog = await getProviders().json()
  expect(
    catalog.providers.find((p: { id: string }) => p.id === "openai").source
  ).toBe("env")
})

test("阻止跨站保存、错误的地址与锁定后的修改", async () => {
  const configData = {
    provider: "custom",
    baseURL: "https://gateway.example.com/v1",
    apiKey: "secret-fake-token",
  }
  expect(
    (await PUT(config(configData, "PUT", "https://other.example.com"))).status
  ).toBe(403)
  for (const baseURL of [
    "http://example.com/v1",
    "https://user:pwd@example.com/v1",
    "https://example.com/v1?token=bad",
    "https://192.168.1.1/v1",
  ]) {
    expect((await PUT(config({ ...configData, baseURL }))).status).toBe(400)
  }
  expect(
    (
      await PUT(
        config({ provider: "custom", baseURL: "http://127.0.0.1:11434/v1" })
      )
    ).status
  ).toBe(200)
  expect((await getProviders().json()).providers.at(-1).configured).toBe(true)
  process.env.WORKBENCH_LOCK_PROVIDERS = "1"
  expect((await PUT(config(configData))).status).toBe(403)
  expect((await DELETE(config({ provider: "custom" }, "DELETE"))).status).toBe(
    403
  )
  expect((await getProviders().json()).providers.at(-1).configured).toBe(false)
})

test("五个供应商都走指定的 SDK 请求，模型用量不混用，不接受对话里的网关和密钥", async () => {
  const id = "gpt-5"
  process.env.CUSTOM_OPENAI_BASE_URL = "https://gateway.example.test/v1"
  process.env.CUSTOM_OPENAI_API_KEY = apiKey("custom")
  process.env.CUSTOM_OPENAI_THINKING_STYLE = "openai_effort"
  const cacheCases = {
    siliconflow: {
      fields: {
        prompt_tokens_details: { cached_tokens: 6, cache_write_tokens: 3 },
      },
      expected: 6,
    },
    openai: {
      fields: { prompt_tokens_details: { cached_tokens: 0 } },
      expected: 0,
    },
    openrouter: { fields: {}, expected: null },
    deepseek: { fields: { prompt_cache_hit_tokens: 7 }, expected: 7 },
    custom: {
      fields: { prompt_tokens_details: { cached_tokens: 500 } },
      expected: null,
    },
  }
  const calls: Array<{
    url: string
    auth: string | null
    body: Record<string, unknown>
  }> = []
  mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const auth = new Headers(init?.headers).get("authorization")
      if (url.startsWith("https://cloud.siliconflow.cn/"))
        return new Response("offline", { status: 503 })
      if (url.includes("/models"))
        return Response.json({
          data: [
            { id, context_length: 65536 },
            { id: "model/2", max_model_len: 32000 },
          ],
        })
      const body = JSON.parse(String(init?.body))
      calls.push({ url, auth, body })
      const provider = PROVIDER_IDS.find((p) => auth === "Bearer " + apiKey(p))
      if (!provider) throw new Error("Unexpected test provider")
      const frames = [
        {
          choices: [
            {
              index: 0,
              delta: { role: "assistant", content: "收到" },
              finish_reason: null,
            },
          ],
        },
        { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        {
          choices: [],
          usage: {
            prompt_tokens: 20,
            completion_tokens: 5,
            total_tokens: 25,
            ...cacheCases[provider].fields,
          },
        },
      ]
      return new Response(
        frames
          .map(
            (f) =>
              "data: " +
              JSON.stringify({
                id: "c1",
                model: id,
                created: 1,
                object: "chat.completion.chunk",
                ...f,
              }) +
              "\n\n"
          )
          .join("") + "data: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } }
      )
    }
  )
  for (const provider of PROVIDER_IDS) {
    const { models } = await (
      await list(
        new Request(origin + "/api/models?fetch=1&provider=" + provider)
      )
    ).json()
    expect(models[0]).toMatchObject({ provider, id, contextWindow: 65536 })
    expect(models[1].contextWindow).toBe(32000)
    const res = await chat(
      request(provider, id, {
        apiKey: "ignored",
        baseURL: "https://untrusted.example",
        contextBudget: 1_000_000,
        customWindow: 1_000_000,
        thinkingMode: "high",
      })
    )
    const text = await res.text()
    expect(res.status).toBe(200)
    expect(text).toContain("收到")
    expect(text).toContain('"limit":65536')
    expect(text).toContain('"cachedInput":' + cacheCases[provider].expected)
    expect(text).toContain('"total":25')
    expect(text).toContain('"modelId":"' + modelKey({ provider, id }) + '"')
    expect(text).not.toContain(apiKey(provider))
    const last = calls.at(-1)!
    expect(last.url).toBe(
      (provider === "custom"
        ? process.env.CUSTOM_OPENAI_BASE_URL
        : PROVIDERS[provider].baseURL) + "/chat/completions"
    )
    expect(last.auth).toBe("Bearer " + apiKey(provider))
    expect(last.body.model).toBe(id)
    if (provider === "siliconflow") expect(last.body.thinking_budget).toBe(8192)
    else expect(last.body).not.toHaveProperty("enable_thinking")
    if (provider === "openai" || provider === "custom")
      expect(last.body.reasoning_effort).toBe("high")
    else expect(last.body).not.toHaveProperty("reasoning_effort")
  }
  expect(calls).toHaveLength(5)
  expect((await chat(request("unknown", id))).status).toBe(400)
  expect((await chat(request("openai", id, { customWindow: -1 }))).status).toBe(
    400
  )
})

test("手填长度只用于当前厂商，不能超过已知容量", () => {
  expect(parseWindow("128k")).toBe(128000)
  expect(parseWindow(" 1M ")).toBe(1000000)
  expect(parseWindow("131072")).toBe(131072)
  for (const raw of ["-1", "1K", "10.1", "1G", "10000001", "1e8"])
    expect(parseWindow(raw)).toBeUndefined()
  expect(effectiveWindow(65536, 1000000)).toBe(65536)
  expect(effectiveWindow(undefined, 512000)).toBe(512000)
  const original = "zai-org/GLM-5.3"
  expect(getModelProfile(original).window).toBe(1048576)
  expect(
    getModelProfile(modelKey({ id: original, provider: "custom" })).window
  ).toBeNull()
})

test("手动上限作用于真实请求，网关只支持对话时也能使用", async () => {
  process.env.CUSTOM_OPENAI_BASE_URL = "http://127.0.0.1:11434/v1"
  const calls: string[] = []
  mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push(url)
      if (new Headers(init?.headers).get("authorization"))
        throw Error("Local gateway should receive no key")
      if (url.endsWith("/models"))
        return new Response("missing", { status: 404 })
      const data = [
        {
          choices: [
            {
              index: 0,
              delta: { role: "assistant", content: "结果" },
              finish_reason: null,
            },
          ],
        },
        { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        {
          choices: [],
          usage: { prompt_tokens: 40, completion_tokens: 3, total_tokens: 43 },
        },
      ]
      return new Response(
        data
          .map(
            (f) =>
              "data: " +
              JSON.stringify({
                id: "1",
                model: "demo",
                created: 10,
                object: "chat.completion.chunk",
                ...f,
              }) +
              "\n\n"
          )
          .join("") + "data: [DONE]\n\n",
        { headers: { "Content-Type": "text/event-stream" } }
      )
    }
  )
  const r = await chat(
    request("custom", "demo", { customWindow: 512000, contextBudget: 512000 })
  )
  const text = await r.text()
  expect(text).toContain('"limit":512000')
  expect(text).toContain('"modelId":"custom|demo"')
  expect(calls).toEqual([
    "http://127.0.0.1:11434/v1/models",
    "http://127.0.0.1:11434/v1/chat/completions",
  ])
})

test("上游报错时隐藏响应内容与凭据", async () => {
  const privateText = "private-test-message"
  mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          error: { message: privateText + " " + apiKey("deepseek") },
        }),
        { status: 400, headers: { "content-type": "application/json" } }
      )
  )
  const r = await chat(request("deepseek", "example-1"))
  const text = await r.text()
  expect(text).not.toContain(apiKey("deepseek"))
  expect(text).not.toContain(privateText)
  expect(text).toContain("模型请求失败")
})
