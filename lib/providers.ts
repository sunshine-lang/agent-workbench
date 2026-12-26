import { randomUUID } from "node:crypto"
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"

import {
  PROVIDER_IDS,
  PROVIDER_NAMES,
  isProviderId,
  type ProviderCatalog,
  type ProviderId,
  type ProviderStatus,
  type ThinkingStyle,
} from "@/lib/provider-types"
import {
  ProviderInputError,
  gatewayRoute,
  validateBaseURL,
} from "@/lib/provider-url"

interface Preset {
  name: string
  baseURL: string
  keyEnv: string
  urlEnv: string
  thinkingStyle: ThinkingStyle
}

export const PROVIDERS: Record<ProviderId, Preset> = {
  siliconflow: {
    name: PROVIDER_NAMES.siliconflow,
    baseURL: "https://api.siliconflow.cn/v1",
    keyEnv: "SILICONFLOW_API_KEY",
    urlEnv: "SILICONFLOW_BASE_URL",
    thinkingStyle: "siliconflow_budget",
  },
  openai: {
    name: PROVIDER_NAMES.openai,
    baseURL: "https://api.openai.com/v1",
    keyEnv: "OPENAI_API_KEY",
    urlEnv: "OPENAI_BASE_URL",
    thinkingStyle: "openai_effort",
  },
  openrouter: {
    name: PROVIDER_NAMES.openrouter,
    baseURL: "https://openrouter.ai/api/v1",
    keyEnv: "OPENROUTER_API_KEY",
    urlEnv: "OPENROUTER_BASE_URL",
    thinkingStyle: "none",
  },
  deepseek: {
    name: PROVIDER_NAMES.deepseek,
    baseURL: "https://api.deepseek.com/v1",
    keyEnv: "DEEPSEEK_API_KEY",
    urlEnv: "DEEPSEEK_BASE_URL",
    thinkingStyle: "none",
  },
  custom: {
    name: PROVIDER_NAMES.custom,
    baseURL: "",
    keyEnv: "CUSTOM_OPENAI_API_KEY",
    urlEnv: "CUSTOM_OPENAI_BASE_URL",
    thinkingStyle: "none",
  },
}

interface Override {
  baseURL: string
  apiKey?: string
  name?: string
  thinkingStyle?: ThinkingStyle
}
type Overrides = Partial<Record<ProviderId, Override>>
// Server only. Keep credentials outside the directory readable by file tools.
function configFile() {
  return path.resolve(process.cwd(), ".agent-workbench", "providers.local.json")
}

export function providersLocked() {
  return process.env.WORKBENCH_LOCK_PROVIDERS === "1"
}

function checkFile(filename: string) {
  const dir = lstatSync(path.dirname(filename), { throwIfNoEntry: false })
  if (dir && (!dir.isDirectory() || dir.isSymbolicLink())) throw new Error()
  const file = lstatSync(filename, { throwIfNoEntry: false })
  if (file && (file.isSymbolicLink() || !file.isFile() || file.nlink !== 1))
    throw new Error()
  return file
}

function readOverrides(): Overrides {
  const filename = configFile()
  if (providersLocked() || !checkFile(filename)) return {}
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 128 * 1024)
      throw new Error()
    const data = JSON.parse(readFileSync(fd, "utf8"))
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw new Error()
    return data
  } finally {
    closeSync(fd)
  }
}

// Keep the small read-modify-rename operation synchronous, with no await between
// reading and replacing the file when two settings requests arrive together.
function writeOverrides(data: Overrides) {
  const filename = configFile()
  mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 })
  checkFile(filename)
  const temp = filename + "." + randomUUID() + ".tmp"
  const fd = openSync(temp, "wx", 0o600)
  try {
    try {
      writeFileSync(fd, JSON.stringify(data, null, 2))
    } finally {
      closeSync(fd)
    }
    checkFile(filename)
    renameSync(temp, filename)
  } catch (error) {
    unlinkSync(temp)
    throw error
  }
}

function isStyle(style: unknown): style is ThinkingStyle {
  return (
    style === "none" ||
    style === "siliconflow_budget" ||
    style === "openai_effort"
  )
}

function checkPublicFields(key: string, name: string, url: string) {
  if (typeof name !== "string" || typeof key !== "string") throw new Error()
  if (
    key &&
    (name === key ||
      (key.length >= 4 && (name.includes(key) || url.includes(key))))
  )
    throw new ProviderInputError("请勿把 API Key 放在网关名称或地址中。")
}

function resolveConfig(id: ProviderId, overrides: Overrides) {
  const preset = PROVIDERS[id]
  const entry = overrides[id]
  const rawURL = process.env[preset.urlEnv]?.trim() || preset.baseURL
  let envURL = ""
  if (rawURL) {
    try {
      envURL = validateBaseURL(rawURL, true)
    } catch {
      // A malformed admin URL must not expose credentials or break other vendors.
    }
  }
  const baseURL = entry ? validateBaseURL(entry.baseURL) : envURL
  // Keep environment keys out of the file, and bind them to the configured origin.
  const sameOrigin =
    envURL && baseURL && new URL(envURL).origin === new URL(baseURL).origin
  const apiKey =
    entry?.apiKey ||
    (!entry || sameOrigin ? process.env[preset.keyEnv]?.trim() : "") ||
    ""
  let { name, thinkingStyle } = preset
  if (id === "custom") {
    name = entry?.name || process.env.CUSTOM_OPENAI_NAME?.trim() || name
    const style =
      entry?.thinkingStyle ?? process.env.CUSTOM_OPENAI_THINKING_STYLE
    if (isStyle(style)) thinkingStyle = style
  }
  checkPublicFields(apiKey, name, baseURL)
  const hasKey = Boolean(apiKey)
  const localGateway =
    id === "custom" &&
    /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(baseURL)
  const status: ProviderStatus = {
    id,
    name,
    baseURL,
    defaultBaseURL: preset.baseURL,
    thinkingStyle,
    source: entry
      ? "override"
      : hasKey || localGateway
        ? "env"
        : "unconfigured",
    overridden: Boolean(entry),
    hasKey,
    configured: (hasKey || localGateway) && Boolean(baseURL),
    keyHint: !hasKey
      ? ""
      : apiKey.length < 8
        ? "已配置"
        : "••••" + apiKey.slice(-4),
  }
  return { status, apiKey }
}

export function getProviderCatalog(): ProviderCatalog {
  const overrides = readOverrides()
  return {
    locked: providersLocked(),
    providers: PROVIDER_IDS.map((id) => resolveConfig(id, overrides).status),
  }
}

export async function resolveProvider(id: ProviderId) {
  const { status, apiKey } = resolveConfig(id, readOverrides())
  const customHost =
    status.overridden && status.baseURL !== status.defaultBaseURL
  const route = status.configured
    ? await gatewayRoute(status.baseURL, customHost)
    : {}
  return { ...status, apiKey, ...route }
}
export type ResolvedProvider = Awaited<ReturnType<typeof resolveProvider>>

export function updateProvider(body: unknown, reset: boolean) {
  if (providersLocked()) throw new Error()
  const input = body as Record<string, unknown> | null
  const id = input?.provider ?? input?.id
  if (!isProviderId(id) || !input)
    throw new ProviderInputError("请选择有效的厂商。")
  const overrides = readOverrides()
  if (reset) {
    if (!overrides[id]) return
    delete overrides[id]
  } else {
    const current = resolveConfig(id, overrides)
    const old = overrides[id]
    const rawURL = input.baseURL ?? current.status.baseURL
    const key = input.apiKey ?? ""
    if (
      typeof rawURL !== "string" ||
      typeof key !== "string" ||
      key.length > 8192 ||
      /[\r\n]/.test(key)
    )
      throw new ProviderInputError("请检查网关地址和密钥。")
    const baseURL = validateBaseURL(rawURL)
    if (
      !key.trim() &&
      current.apiKey &&
      (!current.status.baseURL ||
        new URL(baseURL).origin !== new URL(current.status.baseURL).origin)
    ) {
      throw new ProviderInputError(
        "更换网关地址时，请重新输入 API Key，避免将原密钥发送给其他站点。"
      )
    }
    if (
      !key.trim() &&
      !current.apiKey &&
      !(id === "custom" && new URL(baseURL).protocol === "http:")
    ) {
      throw new ProviderInputError("请先输入 API Key。")
    }
    const entry: Override = { baseURL, apiKey: key.trim() || old?.apiKey }
    if (id === "custom") {
      const style = input.thinkingStyle ?? current.status.thinkingStyle
      const name = input.name ?? current.status.name
      if (
        !isStyle(style) ||
        typeof name !== "string" ||
        name.length > 64 ||
        /[\r\n]/.test(name)
      )
        throw new ProviderInputError("请检查网关名称和思考参数模式。")
      entry.name = name.trim() || PROVIDERS.custom.name
      entry.thinkingStyle = style
    }
    checkPublicFields(
      entry.apiKey || current.apiKey,
      entry.name || current.status.name,
      baseURL
    )
    overrides[id] = entry
  }
  writeOverrides(overrides)
}

export function providerError(error: unknown) {
  return error instanceof ProviderInputError
    ? Response.json({ error: error.message }, { status: 400 })
    : Response.json(
        { error: "无法读取或保存厂商配置，请检查本地配置文件与权限。" },
        { status: 500 }
      )
}
