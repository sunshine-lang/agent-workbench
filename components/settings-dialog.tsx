"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import {
  CheckIcon,
  CloudDownloadIcon,
  CpuIcon,
  DownloadIcon,
  FolderOpenIcon,
  LoaderCircleIcon,
  MonitorIcon,
  MoonIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SparklesIcon,
  SunIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import { type GatewayModel } from "@/lib/models"
import {
  getEffectiveModels,
  ROLE_PRESETS,
  type WorkbenchSettings,
} from "@/lib/settings"
import { type ApiStatus, type SettingsTab } from "@/components/nav-user"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

const NAV_ITEMS: Array<{
  id: SettingsTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: "models", label: "模型与 API", icon: CpuIcon },
  { id: "role", label: "助手角色", icon: SparklesIcon },
  { id: "security", label: "权限与安全", icon: ShieldCheckIcon },
  { id: "appearance", label: "外观与数据", icon: SlidersHorizontalIcon },
]

export function SettingsDialog({
  open,
  tab,
  onOpenChange,
  onTabChange,
  baseModels,
  settings,
  onSettingsChange,
  apiStatus,
  onCheckConnection,
  sessionCount,
  onExportJson,
  onExportCurrentMarkdown,
  onClearAllSessions,
}: {
  open: boolean
  tab: SettingsTab
  onOpenChange: (open: boolean) => void
  onTabChange: (tab: SettingsTab) => void
  baseModels: GatewayModel[]
  settings: WorkbenchSettings
  onSettingsChange: (next: WorkbenchSettings) => void
  apiStatus: ApiStatus
  onCheckConnection: () => Promise<void>
  sessionCount: number
  onExportJson: () => void
  onExportCurrentMarkdown: () => void
  onClearAllSessions: () => void
}) {
  const { theme, setTheme } = useTheme()

  // Model management state
  const [newModelId, setNewModelId] = React.useState("")
  const [newModelName, setNewModelName] = React.useState("")
  const [remoteModels, setRemoteModels] = React.useState<GatewayModel[]>([])
  const [remoteFilter, setRemoteFilter] = React.useState("")
  const [fetchingRemote, setFetchingRemote] = React.useState(false)
  const [remoteError, setRemoteError] = React.useState<string | null>(null)
  const [confirmClear, setConfirmClear] = React.useState(false)

  const effectiveModels = React.useMemo(
    () => getEffectiveModels(baseModels, settings),
    [baseModels, settings]
  )
  const effectiveIds = React.useMemo(
    () => new Set(effectiveModels.map((m) => m.id)),
    [effectiveModels]
  )

  function patch(partial: Partial<WorkbenchSettings>) {
    onSettingsChange({ ...settings, ...partial })
  }

  function addModel(idRaw: string, nameRaw?: string) {
    const id = idRaw.trim()
    if (!id) return
    const name =
      nameRaw?.trim() ||
      (id.includes("/") ? id.split("/").slice(1).join("/") : id).replace(
        /-/g,
        " "
      )

    const nextHidden = settings.hiddenModelIds.filter((x) => x !== id)
    const existsInBase = baseModels.some((m) => m.id === id)
    const existsInCustom = settings.customModels.some((m) => m.id === id)
    const nextCustom =
      existsInBase || existsInCustom
        ? settings.customModels
        : [...settings.customModels, { id, name }]

    patch({ hiddenModelIds: nextHidden, customModels: nextCustom })
  }

  function removeModel(id: string) {
    if (effectiveModels.length <= 1) return
    const isBase = baseModels.some((m) => m.id === id)
    if (isBase) {
      patch({
        hiddenModelIds: settings.hiddenModelIds.includes(id)
          ? settings.hiddenModelIds
          : [...settings.hiddenModelIds, id],
      })
    } else {
      patch({
        customModels: settings.customModels.filter((m) => m.id !== id),
      })
    }
  }

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!newModelId.trim()) return
    addModel(newModelId, newModelName)
    setNewModelId("")
    setNewModelName("")
  }

  async function handleFetchRemoteModels() {
    setFetchingRemote(true)
    setRemoteError(null)
    try {
      const res = await fetch("/api/models?fetch=1")
      const data = await res.json()
      if (!data.connected || !Array.isArray(data.models)) {
        setRemoteError(data.error ?? "拉取模型列表失败")
        return
      }
      setRemoteModels(data.models)
    } catch {
      setRemoteError("网络请求失败，无法拉取硅基流动模型列表")
    } finally {
      setFetchingRemote(false)
    }
  }

  const filteredRemote = React.useMemo(() => {
    const q = remoteFilter.trim().toLowerCase()
    if (!q) return remoteModels.slice(0, 40)
    return remoteModels
      .filter(
        (m) =>
          m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
      )
      .slice(0, 40)
  }, [remoteModels, remoteFilter])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="block gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogTitle className="sr-only">工作台设置</DialogTitle>
        <DialogDescription className="sr-only">
          配置模型、助手角色、权限与外观数据
        </DialogDescription>

        <div className="flex h-[540px] max-h-[82vh] w-full min-w-0 flex-col sm:flex-row">
          {/* Left Settings Navigation (sidebar-13 / Cherry Studio style) */}
          <aside className="bg-muted/30 flex shrink-0 flex-row gap-1 overflow-x-auto border-b p-2.5 sm:w-44 sm:flex-col sm:border-r sm:border-b-0 sm:p-3">
            <div className="text-muted-foreground hidden px-2.5 py-1.5 text-xs font-medium sm:block">
              工作台设置
            </div>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={cn(
                    "hover:bg-muted flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors",
                    active
                      ? "bg-muted text-foreground font-medium"
                      : "text-muted-foreground"
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </aside>

          {/* Right Settings Content */}
          <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-6">
            {tab === "models" && (
              <div className="flex flex-col gap-5">
                <div>
                  <h3 className="text-sm font-medium">API 连接状态</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    当前通过本地 <code className="font-mono">.env.local</code>{" "}
                    接入硅基流动，密钥保存在服务端不暴露给浏览器。
                  </p>
                  <div className="bg-muted/40 mt-3 flex items-center justify-between gap-3 rounded-2xl border p-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium">
                          {apiStatus.provider}
                        </span>
                        <Badge
                          variant={
                            apiStatus.connected ? "secondary" : "destructive"
                          }
                          className="text-[10px]"
                        >
                          {apiStatus.loading
                            ? "检测中"
                            : apiStatus.connected
                              ? "已连通"
                              : "未连通"}
                        </Badge>
                      </div>
                      <div className="text-muted-foreground mt-0.5 truncate font-mono text-[11px]">
                        {apiStatus.baseURL}
                      </div>
                      {apiStatus.error && (
                        <div className="text-destructive mt-1 text-xs">
                          {apiStatus.error}
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={apiStatus.loading}
                      onClick={() => void onCheckConnection()}
                    >
                      <RefreshCwIcon
                        data-icon="inline-start"
                        className={cn(apiStatus.loading && "animate-spin")}
                      />
                      测试连接
                    </Button>
                  </div>
                </div>

                <Separator />

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-medium">可用模型列表</h3>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        直接增删聊天框下拉菜单里的硅基流动模型，无需改代码。
                      </p>
                    </div>
                    {settings.hiddenModelIds.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => patch({ hiddenModelIds: [] })}
                      >
                        <RotateCcwIcon data-icon="inline-start" />
                        恢复默认
                      </Button>
                    )}
                  </div>

                  <div className="mt-3 flex flex-col gap-1.5">
                    {effectiveModels.map((m) => (
                      <div
                        key={m.id}
                        className="bg-background flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium">
                            {m.name}
                          </div>
                          <div className="text-muted-foreground truncate font-mono text-[11px]">
                            {m.id}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={effectiveModels.length <= 1}
                          aria-label={`移除 ${m.name}`}
                          onClick={() => removeModel(m.id)}
                        >
                          <XIcon />
                        </Button>
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={handleAddSubmit}
                    className="mt-3 flex flex-col gap-2 sm:flex-row"
                  >
                    <Input
                      value={newModelId}
                      onChange={(e) => setNewModelId(e.target.value)}
                      placeholder="模型 ID，如 Qwen/Qwen3-32B"
                      className="h-8 flex-1 font-mono text-xs"
                    />
                    <Input
                      value={newModelName}
                      onChange={(e) => setNewModelName(e.target.value)}
                      placeholder="显示名称（可选）"
                      className="h-8 sm:w-32 text-xs"
                    />
                    <Button type="submit" size="sm" variant="secondary">
                      <PlusIcon data-icon="inline-start" />
                      添加
                    </Button>
                  </form>

                  {/* Cherry Studio style: fetch remote SiliconFlow models */}
                  <div className="mt-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={fetchingRemote}
                      onClick={() => void handleFetchRemoteModels()}
                    >
                      {fetchingRemote ? (
                        <LoaderCircleIcon
                          data-icon="inline-start"
                          className="animate-spin"
                        />
                      ) : (
                        <CloudDownloadIcon data-icon="inline-start" />
                      )}
                      从硅基流动拉取模型列表
                    </Button>
                    {remoteError && (
                      <p className="text-destructive mt-1.5 text-xs">
                        {remoteError}
                      </p>
                    )}

                    {remoteModels.length > 0 && (
                      <div className="bg-muted/30 mt-2.5 flex flex-col gap-2 rounded-2xl border p-2.5">
                        <Input
                          value={remoteFilter}
                          onChange={(e) => setRemoteFilter(e.target.value)}
                          placeholder={`搜索已拉取的 ${remoteModels.length} 个模型…`}
                          className="h-7 text-xs"
                        />
                        <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                          {filteredRemote.map((m) => {
                            const added = effectiveIds.has(m.id)
                            return (
                              <div
                                key={m.id}
                                className="hover:bg-muted flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs"
                              >
                                <span className="truncate font-mono text-[11px]">
                                  {m.id}
                                </span>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant={added ? "ghost" : "secondary"}
                                  disabled={added}
                                  onClick={() => addModel(m.id, m.name)}
                                >
                                  {added ? (
                                    <>
                                      <CheckIcon data-icon="inline-start" />
                                      已添加
                                    </>
                                  ) : (
                                    <>
                                      <PlusIcon data-icon="inline-start" />
                                      添加
                                    </>
                                  )}
                                </Button>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <Separator />

                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">生成温度（Temperature）</h3>
                    <span className="font-mono text-xs font-medium">
                      {settings.temperature.toFixed(1)}
                    </span>
                  </div>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    数值越低输出越稳定严谨（写代码推荐 0.2~0.5），越高越有发散创意。
                  </p>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.1}
                    value={settings.temperature}
                    onChange={(e) =>
                      patch({ temperature: Number(e.target.value) })
                    }
                    className="accent-primary mt-3 w-full cursor-pointer"
                  />
                  <div className="text-muted-foreground mt-1 flex justify-between text-[11px]">
                    <span>0.0 严谨</span>
                    <span>0.7 均衡</span>
                    <span>1.5 发散</span>
                  </div>
                </div>
              </div>
            )}

            {tab === "role" && (
              <div className="flex flex-col gap-5">
                <div>
                  <h3 className="text-sm font-medium">助手角色预设</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    选择不同的工作模式，AI 会自动切换对应的侧重点与回复风格。
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {ROLE_PRESETS.map((preset) => {
                      const selected = settings.roleId === preset.id
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => patch({ roleId: preset.id })}
                          className={cn(
                            "hover:bg-muted/60 flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-colors",
                            selected &&
                              "border-primary bg-primary/5 ring-primary/20 ring-1"
                          )}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-xs font-medium">
                              {preset.name}
                            </span>
                            {selected && (
                              <Badge variant="secondary" className="text-[10px]">
                                当前
                              </Badge>
                            )}
                          </div>
                          <p className="text-muted-foreground text-[11px] leading-relaxed">
                            {preset.description}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <Separator />

                <div>
                  <h3 className="text-sm font-medium">自定义全局提示词</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    每次对话都会附加给 AI，适合写你的个人偏好（如语言风格、技术栈偏好）。
                  </p>
                  <Textarea
                    value={settings.customSystemPrompt}
                    onChange={(e) =>
                      patch({ customSystemPrompt: e.target.value })
                    }
                    rows={5}
                    placeholder="例如：始终用中文回答，写 HTML 时优先使用现代简约卡片风，代码里添加简洁中文注释。"
                    className="mt-3 text-xs"
                  />
                </div>
              </div>
            )}

            {tab === "security" && (
              <div className="flex flex-col gap-5">
                <div>
                  <h3 className="text-sm font-medium">工具执行审批策略</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    控制 AI 在调用本地文件或终端命令前是否需要你的手动确认。
                  </p>

                  <div className="mt-3 flex flex-col gap-3">
                    <div className="bg-muted/30 flex items-center justify-between gap-4 rounded-2xl border p-3.5">
                      <div className="min-w-0">
                        <div className="text-xs font-medium">
                          新建 / 修改文件前先确认
                        </div>
                        <p className="text-muted-foreground mt-0.5 text-[11px] leading-relaxed">
                          开启后，AI 每次调用{" "}
                          <code className="font-mono">write_file</code> 或{" "}
                          <code className="font-mono">edit_file</code>{" "}
                          都会弹出审批卡片，经你点击「允许写入」后才落盘。
                        </p>
                      </div>
                      <Switch
                        checked={settings.requireEditApproval}
                        onCheckedChange={(checked) =>
                          patch({ requireEditApproval: checked })
                        }
                      />
                    </div>

                    <div className="bg-muted/30 flex items-center justify-between gap-4 rounded-2xl border p-3.5">
                      <div className="min-w-0">
                        <div className="text-xs font-medium">
                          删除文件与执行终端命令
                        </div>
                        <p className="text-muted-foreground mt-0.5 text-[11px] leading-relaxed">
                          <code className="font-mono">delete_file</code> 与{" "}
                          <code className="font-mono">run_command</code>{" "}
                          涉及高危操作，始终需要手动审批。
                        </p>
                      </div>
                      <Badge variant="secondary" className="shrink-0 text-[10px]">
                        始终审批
                      </Badge>
                    </div>
                  </div>
                </div>

                <Separator />

                <div>
                  <h3 className="text-sm font-medium">本地工作区沙箱目录</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    所有文件读写与命令执行均限制在以下目录内，不会影响项目其他文件。
                  </p>
                  <div className="bg-muted/40 mt-3 flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 font-mono text-xs">
                    <FolderOpenIcon className="size-4 shrink-0 opacity-60" />
                    <span className="min-w-0 flex-1 break-all">
                      {apiStatus.workspaceRoot || "workspace/"}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {tab === "appearance" && (
              <div className="flex flex-col gap-5">
                <div>
                  <h3 className="text-sm font-medium">工作台昵称</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    显示在左下角用户卡片上。
                  </p>
                  <Input
                    value={settings.userName}
                    onChange={(e) => patch({ userName: e.target.value })}
                    placeholder="本地工作台"
                    className="mt-2.5 h-8 max-w-xs text-xs"
                  />
                </div>

                <Separator />

                <div>
                  <h3 className="text-sm font-medium">外观主题</h3>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {[
                      { id: "light", label: "浅色", icon: SunIcon },
                      { id: "dark", label: "深色", icon: MoonIcon },
                      { id: "system", label: "跟随系统", icon: MonitorIcon },
                    ].map((opt) => {
                      const Icon = opt.icon
                      const active = theme === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setTheme(opt.id)}
                          className={cn(
                            "hover:bg-muted flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs transition-colors",
                            active &&
                              "border-primary bg-primary/5 font-medium ring-1 ring-primary/20"
                          )}
                        >
                          <Icon className="size-3.5" />
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <Separator />

                <div>
                  <h3 className="text-sm font-medium">会话数据管理</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    当前浏览器本地共保存了 {sessionCount} 个会话，可随时导出备份。
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={onExportCurrentMarkdown}
                    >
                      <DownloadIcon data-icon="inline-start" />
                      导出当前会话 (MD)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={onExportJson}
                    >
                      <DownloadIcon data-icon="inline-start" />
                      备份全部会话 (JSON)
                    </Button>
                  </div>

                  <div className="mt-4">
                    {confirmClear ? (
                      <div className="flex items-center gap-2">
                        <span className="text-destructive text-xs">
                          确认清空全部 {sessionCount} 个会话？此操作不可撤销。
                        </span>
                        <Button
                          type="button"
                          variant="destructive"
                          size="xs"
                          onClick={() => {
                            onClearAllSessions()
                            setConfirmClear(false)
                            onOpenChange(false)
                          }}
                        >
                          确认清空
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setConfirmClear(false)}
                        >
                          取消
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => setConfirmClear(true)}
                      >
                        <Trash2Icon data-icon="inline-start" />
                        清空全部历史会话
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
