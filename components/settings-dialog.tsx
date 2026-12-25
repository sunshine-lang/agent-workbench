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
  PinIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SunIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import {
  formatBudget,
  getModelProfile,
  loadContextBudget,
  type GatewayModel,
} from "@/lib/models"
import { type StoredSession } from "@/lib/session-history"
import { RestoreBackup } from "@/components/session-history"
import { PERMISSION_MODES } from "@/lib/permissions"
import {
  getDefaultModelId,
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
import { cn } from "@/lib/utils"

const NAV_ITEMS: Array<{
  id: SettingsTab
  label: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: "models", label: "模型与 API", icon: CpuIcon },
  { id: "security", label: "权限与安全", icon: ShieldCheckIcon },
  { id: "appearance", label: "外观与数据", icon: SlidersHorizontalIcon },
]

export function SettingsDialog({
  open,
  tab,
  onOpenChange,
  onTabChange,
  settings,
  effectiveModels,
  onFetchModels,
  onSettingsChange,
  apiStatus,
  onCheckConnection,
  sessionCount,
  saveStatus,
  onRestore,
  onExportJson,
  onExportCurrentMarkdown,
  onClearAllSessions,
}: {
  open: boolean
  tab: SettingsTab
  onOpenChange: (open: boolean) => void
  onTabChange: (tab: SettingsTab) => void
  settings: WorkbenchSettings
  effectiveModels: GatewayModel[]
  onFetchModels: () => Promise<GatewayModel[]>
  onSettingsChange: (next: WorkbenchSettings) => void
  apiStatus: ApiStatus
  onCheckConnection: () => Promise<void>
  sessionCount: number
  saveStatus: "saved" | "saving" | "error"
  onRestore: (backup: StoredSession[]) => number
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

  const effectiveIds = React.useMemo(
    () => new Set(effectiveModels.map((m) => m.id)),
    [effectiveModels]
  )
  const defaultModelId = getDefaultModelId(settings)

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

    if (settings.customModels.some((m) => m.id === id)) return
    patch({ customModels: [...settings.customModels, { id, name }] })
  }

  function togglePin(id: string) {
    patch({
      customModels: settings.customModels.map((model) =>
        model.id === id ? { ...model, pinned: !model.pinned } : model
      ),
    })
  }

  function removeModel(id: string) {
    const remaining = settings.customModels.filter((m) => m.id !== id)
    patch({
      customModels: remaining,
      defaultModelId: id === defaultModelId ? remaining[0]?.id : defaultModelId,
    })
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
      setRemoteModels(await onFetchModels())
    } catch (error) {
      setRemoteError(error instanceof Error ? error.message : "无法拉取硅基流动模型列表")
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
          配置模型、权限与外观数据
        </DialogDescription>

        <div className="flex h-[540px] max-h-[82vh] w-full min-w-0 flex-col sm:flex-row">
          {/* Left Settings Navigation (sidebar-13 / Cherry Studio style) */}
          <aside className="bg-muted/30 flex shrink-0 flex-row gap-1 overflow-x-auto border-b p-2.5 pr-12 sm:w-44 sm:flex-col sm:border-r sm:border-b-0 sm:p-3">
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
                    "hover:bg-muted flex shrink-0 items-center gap-2 rounded-xl px-1.5 py-2 text-xs transition-colors sm:px-2.5",
                    active
                      ? "bg-muted text-foreground font-medium"
                      : "text-muted-foreground"
                  )}
                >
                  <Icon className="size-4 shrink-0 max-sm:hidden" />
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
                  <div>
                    <h3 className="text-sm font-medium">可用模型列表</h3>
                    <p className="text-muted-foreground mt-0.5 text-xs">
                      默认模型只用于新会话，已有会话保留原来的选择。
                    </p>
                  </div>

                  <div className="mt-3 flex flex-col gap-1.5">
                    {effectiveModels.length === 0 && (
                      <p className="text-muted-foreground rounded-xl border border-dashed px-3 py-4 text-center text-xs">
                        还没有模型。填入模型 ID，或从硅基流动拉取后添加。
                      </p>
                    )}
                    {effectiveModels.map((m) => {
                      const profile = getModelProfile(m.id, m.contextWindow)
                      const isDefault = m.id === defaultModelId
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-1.5 rounded-xl border bg-background px-2 py-2 sm:gap-2 sm:px-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium">
                              {m.name}
                            </div>
                            <div className="truncate font-mono text-[11px] text-muted-foreground">
                              {m.id}
                            </div>
                            <div className="mt-1 text-[11px] text-muted-foreground"
                              title={profile.window ? `模型上限 ${profile.window.toLocaleString("zh-CN")} tokens` : undefined}
                            >
                              上下文 {formatBudget(loadContextBudget(m.id, m.contextWindow))} ·{" "}
                              {profile.window ? "上限" : "预估上限"}{" "}
                              {formatBudget(
                                profile.window ?? profile.initial
                              )}
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant={isDefault ? "default" : "secondary"}
                            className="rounded-full"
                            aria-label={
                              isDefault
                                ? `${m.name} 已是默认模型`
                                : `${m.name} 设为默认`
                            }
                            aria-pressed={isDefault}
                            onClick={() => patch({ defaultModelId: m.id })}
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
                            aria-label={`${m.pinned ? "取消置顶" : "置顶"} ${m.name}`}
                            aria-pressed={!!m.pinned}
                            onClick={() => togglePin(m.id)}
                          >
                            <PinIcon
                              className={
                                m.pinned ? "fill-current" : "text-muted-foreground"
                              }
                            />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`移除 ${m.name}`}
                            onClick={() => removeModel(m.id)}
                          >
                            <XIcon />
                          </Button>
                        </div>
                      )
                    })}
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
                                {m.contextWindow && (
                                  <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground">
                                    {formatBudget(m.contextWindow)}
                                  </span>
                                )}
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
              </div>
            )}

            {tab === "security" && (
              <div className="flex flex-col gap-5">
                <div>
                  <h3 className="text-sm font-medium">批准方式</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    在输入框左侧切换。计划模式在加号菜单里单独打开。
                  </p>

                  <div className="mt-3 flex flex-col gap-2">
                    {PERMISSION_MODES.map((mode) => {
                      const active = settings.permissionMode === mode.value
                      return (
                        <div
                          key={mode.value}
                          className={cn(
                            "flex items-center justify-between gap-4 rounded-2xl border p-3.5",
                            mode.value === "full"
                              ? "border-destructive/30 bg-destructive/5"
                              : "bg-muted/30"
                          )}
                        >
                          <div className="min-w-0">
                            <div
                              className={cn(
                                "text-xs font-medium",
                                mode.value === "full" && "text-destructive"
                              )}
                            >
                              {mode.label}
                            </div>
                            <p className="text-muted-foreground mt-0.5 text-[11px] leading-relaxed">
                              {mode.description}
                            </p>
                          </div>
                          {active && (
                            <Badge
                              variant="secondary"
                              className="shrink-0 text-[10px]"
                            >
                              当前
                            </Badge>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>

                <Separator />

                <div>
                  <h3 className="text-sm font-medium">本地工作区目录</h3>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    文件工具在此目录内读写。命令从这里启动，可能影响其他目录。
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
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-medium">会话数据管理</h3>
                    <Badge variant={saveStatus === "error" ? "destructive" : "secondary"}>
                      {saveStatus === "error" ? "未保存，请先备份" : saveStatus === "saving" ? "正在保存…" : "已保存到此浏览器"}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                    共 {sessionCount} 个会话。换浏览器、换端口或清理网站数据前，请先备份。备份包含消息和工具结果，不含草稿和工作区目录。
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2 [&>button]:text-xs">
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
                    <RestoreBackup onRestore={onRestore} saveStatus={saveStatus} />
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
