"use client"

import * as React from "react"
import {
  CheckIcon,
  CloudDownloadIcon,
  LoaderCircleIcon,
  LockKeyholeIcon,
  PlusIcon,
  PinIcon,
  PencilIcon,
  RefreshCwIcon,
  XIcon,
} from "lucide-react"

import type { ApiStatus, CheckProvider } from "@/hooks/use-providers"
import {
  isModelAllowed,
  formatBudget,
  getModelProfile,
  loadContextBudget,
  parseWindow,
  modelName,
  type GatewayModel,
} from "@/lib/models"
import type {
  ProviderCatalog,
  ProviderId,
  ProviderStatus,
  ThinkingStyle,
} from "@/lib/provider-types"
import { getDefaultModelId, type WorkbenchSettings } from "@/lib/settings"
import { modelKey } from "@/lib/provider-types"
import { modelWindow } from "@/lib/model-windows"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

const sources = {
  env: "环境变量",
  override: "来自设置",
  unconfigured: "未配置",
}
const styles = [
  { value: "none", label: "不传思考参数" },
  { value: "openai_effort", label: "OpenAI · 推理强度" },
  { value: "siliconflow_budget", label: "SiliconFlow · 思考预算" },
]

export interface ProviderSettingsProps {
  apiStatus: ApiStatus
  onCheckConnection: CheckProvider
  onProvidersChange: (catalog: ProviderCatalog, id: ProviderId) => void
  onReload: () => void
  settings: WorkbenchSettings
  effectiveModels: GatewayModel[]
  onSettingsChange: (next: WorkbenchSettings) => void
}

export function ProviderSettings(props: ProviderSettingsProps) {
  const { apiStatus, onReload } = props
  const [chosen, setSelected] = React.useState<ProviderId>()
  const selected = chosen ?? apiStatus.id
  const provider = apiStatus.providers.find((p) => p.id === selected)

  if (!provider)
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {apiStatus.error || "正在读取厂商配置…"}
        {apiStatus.error && (
          <Button size="xs" variant="outline" onClick={onReload}>
            重试
          </Button>
        )}
      </div>
    )
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <h3 className="text-sm font-medium">模型与 API</h3>
      <div
        role="group"
        aria-label="选择模型厂商"
        className="grid grid-cols-2 gap-1 rounded-2xl bg-muted/70 p-1 min-[410px]:grid-cols-3 md:grid-cols-5"
      >
        {apiStatus.providers.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-label={item.name}
            aria-pressed={item.id === selected}
            title={item.name + " · " + sources[item.source]}
            onClick={() => {
              setSelected(item.id)
              if (
                item.id !== selected &&
                item.configured &&
                item.id !== apiStatus.id
              )
                void props.onCheckConnection(item.id)
            }}
            className={cn(
              "min-w-0 rounded-xl px-2 py-2 text-left transition-colors hover:bg-background/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-[410px]:last:col-span-2",
              item.id === selected &&
                "bg-background shadow-sm hover:bg-background"
            )}
          >
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  item.configured ? "bg-emerald-500" : "bg-muted-foreground/40"
                )}
              />
              <span className="truncate">
                {item.id === "siliconflow" ? "硅基流动" : item.name}
              </span>
            </span>
            <span className="mt-1 block truncate text-[10px] text-muted-foreground">
              {sources[item.source]}
            </span>
          </button>
        ))}
      </div>
      {apiStatus.locked && (
        <div className="flex items-start gap-2 text-xs text-muted-foreground">
          <LockKeyholeIcon className="size-4 shrink-0" />
          <span className="break-words">
            厂商配置只读。管理员已启用 <code>WORKBENCH_LOCK_PROVIDERS=1</code>
            ，仅使用 .env.local。
          </span>
        </div>
      )}
      <ProviderPanel
        key={provider.id + String(apiStatus.locked)}
        {...props}
        provider={provider}
      />
    </div>
  )
}

function ProviderPanel({
  apiStatus,
  provider,
  onCheckConnection,
  onProvidersChange,
  onReload,
  settings,
  effectiveModels,
  onSettingsChange,
}: ProviderSettingsProps & { provider: ProviderStatus }) {
  const { id } = provider
  const [baseURL, setBaseURL] = React.useState(provider.baseURL)
  const [name, setName] = React.useState(provider.name)
  const [style, setStyle] = React.useState(provider.thinkingStyle)
  const keyInput = React.useRef<HTMLInputElement>(null)
  const [hasInput, setHasInput] = React.useState(false)
  const [action, setAction] = React.useState<
    "save" | "reset" | "test" | "fetch" | null
  >(null)
  const [notice, setNotice] = React.useState<{
    text: string
    error?: boolean
  }>()
  const [remote, setRemote] = React.useState<GatewayModel[]>()
  const [query, setQuery] = React.useState("")
  const [newId, setNewId] = React.useState("")
  const [addError, setAddError] = React.useState("")
  const busy = action !== null
  const dirty =
    hasInput ||
    baseURL !== provider.baseURL ||
    name !== provider.name ||
    style !== provider.thinkingStyle
  const readOnly = apiStatus.locked || busy
  const models = effectiveModels.filter((m) => m.provider === id)
  const defaultId = getDefaultModelId(settings)
  const added = new Set(models.map((m) => m.id))
  const results = remote?.filter((m) =>
    (m.id + " " + m.name).toLowerCase().includes(query.trim().toLowerCase())
  )
  const keyHint =
    provider.keyHint === "已配置"
      ? "已配置"
      : "已配置（" + provider.keyHint + "）"

  async function save(reset: boolean) {
    if (readOnly) return
    if (
      reset &&
      !window.confirm(
        "恢复 " +
          provider.name +
          " 的环境配置？将移除在这里保存的密钥和地址，已添加的模型保留。"
      )
    )
      return
    setAction(reset ? "reset" : "save")
    setNotice(undefined)
    try {
      const res = await fetch("/api/providers", {
        method: reset ? "DELETE" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reset
            ? { provider: id }
            : {
                provider: id,
                baseURL,
                apiKey: keyInput.current?.value,
                ...(id === "custom" ? { name, thinkingStyle: style } : {}),
              }
        ),
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 403 && data.locked) onReload()
        setNotice({ error: true, text: data.error || "未能保存厂商配置。" })
        return
      }
      const next = (data as ProviderCatalog).providers.find((p) => p.id === id)!
      setBaseURL(next.baseURL)
      setName(next.name)
      setStyle(next.thinkingStyle)
      setRemote(undefined)
      setQuery("")
      onProvidersChange(data, id)
      setNotice({ text: reset ? "已恢复默认配置。" : "已保存。" })
    } catch {
      setNotice({ error: true, text: "无法保存配置，请检查本地服务。" })
    } finally {
      if (keyInput.current) keyInput.current.value = ""
      setHasInput(false)
      setAction(null)
    }
  }

  async function probe(fetchModels: boolean) {
    setAction(fetchModels ? "fetch" : "test")
    setNotice(undefined)
    const result = await onCheckConnection(id, fetchModels)
    if (fetchModels) {
      setRemote(result.models)
      setQuery("")
    }
    setNotice(
      result.connected
        ? {
            text: fetchModels
              ? "已获取 " + (result.models?.length ?? 0) + " 个模型。"
              : "连接成功。",
          }
        : { text: result.error ?? "连接失败，请检查配置。", error: true }
    )
    setAction(null)
  }

  function addModel(model: GatewayModel) {
    if (
      !isModelAllowed(model.id) ||
      added.has(model.id) ||
      model.provider !== id
    )
      return
    onSettingsChange({
      ...settings,
      customModels: [
        ...settings.customModels,
        {
          provider: id,
          id: model.id,
          name: model.name,
          customWindow: model.customWindow,
        },
      ],
    })
  }

  function updateModel(model: GatewayModel, patch: Partial<GatewayModel>) {
    const key = modelKey(model)
    onSettingsChange({
      ...settings,
      customModels: settings.customModels.map((m) =>
        modelKey(m) === key ? { ...m, ...patch } : m
      ),
    })
  }

  function removeModel(model: GatewayModel) {
    const key = modelKey(model)
    const rest = settings.customModels.filter((m) => modelKey(m) !== key)
    onSettingsChange({
      ...settings,
      customModels: rest,
      defaultModelId:
        key === defaultId ? rest[0] && modelKey(rest[0]) : defaultId,
    })
  }

  function manualAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const modelId = newId.trim()
    if (!isModelAllowed(modelId) || added.has(modelId)) return
    const raw = String(form.get("contextWindow") ?? "").trim()
    const customWindow = parseWindow(raw)
    const known =
      remote?.find((m) => m.id === modelId)?.contextWindow ??
      (id === "siliconflow" ? modelWindow(modelId) : undefined)
    const error = windowError(raw, known)
    if (error) {
      setAddError(error)
      return
    }
    addModel({
      provider: id,
      id: modelId,
      name: String(form.get("alias")).trim() || modelName(modelId),
      customWindow,
    })
    e.currentTarget.reset()
    setNewId("")
    setAddError("")
  }

  return (
    <>
      <form
        className="space-y-3 text-xs"
        autoComplete="off"
        onChange={() => setNotice(undefined)}
        onSubmit={(e) => {
          e.preventDefault()
          void save(false)
        }}
      >
        {id === "custom" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5">
              网关名称
              <Input
                disabled={readOnly}
                className="h-8 text-xs"
                value={name}
                maxLength={64}
                placeholder="自定义网关"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="grid gap-1.5">
              <span>思考参数</span>
              <Select
                items={styles}
                value={style}
                disabled={readOnly}
                onValueChange={(value) => {
                  if (value) {
                    setStyle(value as ThinkingStyle)
                    setNotice(undefined)
                  }
                }}
              >
                <SelectTrigger className="w-full text-xs" aria-label="思考参数">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {styles.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        <label className="grid items-center gap-1.5 sm:grid-cols-[5rem_1fr]">
          Base URL
          <Input
            type="url"
            required
            disabled={readOnly}
            className="h-8 min-w-0 font-mono text-xs"
            value={baseURL}
            placeholder={
              provider.defaultBaseURL || "https://gateway.example.com/v1"
            }
            spellCheck={false}
            onChange={(e) => setBaseURL(e.target.value)}
          />
        </label>
        <label className="grid items-center gap-1.5 sm:grid-cols-[5rem_1fr]">
          API Key
          <Input
            ref={keyInput}
            type="password"
            autoComplete="new-password"
            disabled={readOnly}
            onChange={(e) => setHasInput(Boolean(e.target.value.trim()))}
            className="h-8 min-w-0 text-xs"
            placeholder={
              provider.hasKey
                ? keyHint + (apiStatus.locked ? "" : "，留空保持不变")
                : "输入 API Key，仅保存在服务端"
            }
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={readOnly || !baseURL.trim() || !dirty}
          >
            保存
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || !provider.configured || dirty}
            onClick={() => void probe(false)}
          >
            <RefreshCwIcon
              className={cn(action === "test" && "animate-spin")}
            />
            测试连接
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="ml-auto text-muted-foreground"
            disabled={readOnly || !provider.overridden}
            onClick={() => void save(true)}
          >
            恢复默认
          </Button>
        </div>
        <div
          role="status"
          className={cn(
            "text-xs leading-5 text-muted-foreground",
            notice?.error && "text-destructive"
          )}
        >
          {notice?.error
            ? notice.text
            : dirty
              ? "保存后可测试连接。密钥以明文保存在本机，更换站点需重新输入。"
              : notice?.text ||
                (id === apiStatus.id && apiStatus.error) ||
                (apiStatus.locked
                  ? "可测试连接并管理本浏览器的模型列表。"
                  : provider.configured
                    ? "密钥留空则保持不变。恢复默认只影响当前厂商。"
                    : id === "custom"
                      ? "填写 OpenAI 兼容地址。HTTP 本机网关可不填密钥。"
                      : "请先保存地址和密钥，再测试连接。")}
        </div>
      </form>

      <Separator />
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">
            已添加模型{" "}
            <span className="ml-1 font-mono text-xs text-muted-foreground">
              {models.length}
            </span>
          </h3>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={busy || !provider.configured || dirty}
            onClick={() => void probe(true)}
          >
            {action === "fetch" ? (
              <LoaderCircleIcon className="animate-spin" />
            ) : (
              <CloudDownloadIcon />
            )}
            从{id === "siliconflow" ? "硅基流动" : provider.name}拉取模型列表
          </Button>
        </div>
        {remote && (
          <div className="space-y-2 rounded-2xl border bg-muted/30 p-2.5">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`搜索已拉取的 ${remote.length} 个模型…`}
              aria-label="搜索远端模型"
              className="h-8 text-xs"
            />
            <div className="max-h-40 space-y-1 overflow-y-auto">
              {!results?.length && (
                <p className="p-2 text-xs text-muted-foreground">
                  没有匹配的模型。
                </p>
              )}
              {results?.map((model) => (
                <div
                  key={model.id}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-muted"
                >
                  <span
                    title={model.id}
                    className="truncate font-mono text-[11px]"
                  >
                    {model.id}
                  </span>
                  {model.contextWindow && (
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground tabular-nums">
                      {formatBudget(model.contextWindow)}
                    </span>
                  )}
                  <Button
                    type="button"
                    size="xs"
                    variant={added.has(model.id) ? "ghost" : "secondary"}
                    disabled={added.has(model.id)}
                    onClick={() => addModel(model)}
                  >
                    {added.has(model.id) ? (
                      <>
                        <CheckIcon /> 已添加
                      </>
                    ) : (
                      <>
                        <PlusIcon /> 添加
                      </>
                    )}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        {models.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
            还没有添加模型。可以手动输入模型 ID，或从列表中添加。
          </p>
        ) : (
          <div className="divide-y rounded-xl border px-3">
            {models.map((m) => (
              <ModelRow
                key={modelKey(m)}
                model={m}
                isDefault={modelKey(m) === defaultId}
                onDefault={() =>
                  onSettingsChange({ ...settings, defaultModelId: modelKey(m) })
                }
                onUpdate={(patch) => updateModel(m, patch)}
                onRemove={() => removeModel(m)}
              />
            ))}
          </div>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          默认模型仅用于新会话。点击模型下方的上限可调整可用长度。
        </p>
        <form
          onSubmit={manualAdd}
          onChange={() => setAddError("")}
          className="grid gap-2 min-[440px]:grid-cols-2 sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr_auto]"
        >
          <Input
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            placeholder="模型 ID"
            aria-label="模型 ID"
            required
            spellCheck={false}
            className="h-8 min-w-0 font-mono text-xs"
          />
          <Input
            name="alias"
            placeholder="显示名称（可选）"
            aria-label="显示名称"
            className="h-8 min-w-0 text-xs"
          />
          <Input
            name="contextWindow"
            type="text"
            autoComplete="off"
            placeholder="上限，如 128K"
            aria-label="上下文上限（token）"
            className="h-8 min-w-0 text-xs"
          />
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            disabled={!isModelAllowed(newId.trim()) || added.has(newId.trim())}
          >
            <PlusIcon /> 添加
          </Button>
        </form>
        {addError && (
          <p role="alert" className="text-xs text-destructive">
            {addError}
          </p>
        )}
        {newId &&
          (!isModelAllowed(newId.trim()) || added.has(newId.trim())) && (
            <p className="text-xs text-muted-foreground">
              {added.has(newId.trim())
                ? "当前厂商已添加该模型。"
                : "请输入有效的模型 ID。"}
            </p>
          )}
      </section>
    </>
  )
}

function windowError(text: string, official?: number) {
  if (!text.trim()) return
  const size = parseWindow(text)
  if (!size) return "请输入 4,096 到 10,000,000 之间的整数，或填写 128K、1M。"
  if (official && size > official)
    return `不能超过厂商上限 ${official.toLocaleString("zh-CN")} tokens。`
}

function ModelRow({
  model: m,
  isDefault,
  onUpdate,
  onDefault,
  onRemove,
}: {
  model: GatewayModel
  isDefault: boolean
  onUpdate: (patch: Partial<GatewayModel>) => void
  onDefault: () => void
  onRemove: () => void
}) {
  const [editing, setEditing] = React.useState(false)
  const [text, setText] = React.useState("")
  const key = modelKey(m)
  const profile = getModelProfile(key, m.contextWindow)
  const budget = loadContextBudget(key, m.contextWindow)
  const size = m.contextWindow ?? profile.initial
  const error = windowError(text, m.officialWindow)
  const capped = !!(
    m.customWindow &&
    m.officialWindow &&
    m.customWindow > m.officialWindow
  )
  function apply(value?: number) {
    onUpdate({ customWindow: value })
    setEditing(false)
  }
  return (
    <div className="py-2.5">
      <div className="flex items-center justify-between gap-1.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium" title={m.name}>
            {m.name}
          </div>
          <div
            className="truncate font-mono text-[11px] text-muted-foreground"
            title={m.id}
          >
            {m.id}
          </div>
        </div>
        <Button
          type="button"
          size="xs"
          className="rounded-full"
          variant={isDefault ? "default" : "secondary"}
          aria-pressed={isDefault}
          aria-label={m.name + (isDefault ? " 已是默认模型" : " 设为默认")}
          onClick={onDefault}
        >
          {isDefault ? (
            <>
              <CheckIcon />
              默认
            </>
          ) : (
            "设为默认"
          )}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          title={m.pinned ? "取消置顶" : "在模型列表置顶"}
          aria-label={(m.pinned ? "取消置顶 " : "置顶 ") + m.name}
          aria-pressed={!!m.pinned}
          onClick={() => onUpdate({ pinned: !m.pinned })}
        >
          <PinIcon
            className={m.pinned ? "fill-current" : "text-muted-foreground"}
          />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={"移除 " + m.name}
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      </div>
      <button
        type="button"
        aria-expanded={editing}
        aria-label={"调整 " + m.name + " 上下文上限"}
        title={size.toLocaleString("zh-CN") + " tokens"}
        onClick={() => {
          setText(String(m.customWindow ?? ""))
          setEditing(!editing)
        }}
        className="mt-1 flex items-center gap-1.5 rounded text-[11px] text-muted-foreground hover:text-foreground"
      >
        <span>
          上下文 {formatBudget(budget)} ·{" "}
          {capped
            ? "已限制到"
            : m.customWindow
              ? "自定义上限"
              : m.officialWindow
                ? "上限"
                : "预估上限"}{" "}
          {formatBudget(size)}
        </span>
        <PencilIcon className="size-3" />
      </button>
      {editing && (
        <form
          className="mt-2 space-y-2 rounded-xl bg-muted/50 p-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            if (!error) apply(parseWindow(text))
          }}
        >
          <div className="text-xs">
            {m.officialWindow
              ? "厂商上限 " +
                m.officialWindow.toLocaleString("zh-CN") +
                " tokens"
              : "厂商未公布上限，可根据模型说明填写。"}
          </div>
          <div className="grid grid-cols-3 items-center gap-1.5 sm:flex">
            <Input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="col-span-3 h-8 min-w-0 flex-1 text-xs"
              aria-label="新的上下文上限"
              placeholder="128K、1M 或准确数值"
            />
            <Button size="xs" type="submit" disabled={!!error || !text.trim()}>
              应用
            </Button>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => apply()}
            >
              恢复自动
            </Button>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setEditing(false)}
            >
              取消
            </Button>
          </div>
          {error ? (
            <div role="alert" className="text-xs text-destructive">
              {error}
            </div>
          ) : (
            <div className="text-[11px] text-muted-foreground">
              1K = 1,000 tokens，1M = 1,000,000 tokens。仅影响此厂商下的该模型。
            </div>
          )}
        </form>
      )}
    </div>
  )
}
