"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import {
  CpuIcon,
  DownloadIcon,
  FolderOpenIcon,
  MonitorIcon,
  MoonIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  SunIcon,
  Trash2Icon,
} from "lucide-react"

import { ProviderSettings, type ProviderSettingsProps } from "@/components/provider-settings"
import { type StoredSession } from "@/lib/session-history"
import { RestoreBackup } from "@/components/session-history"
import { PERMISSION_MODES } from "@/lib/permissions"
import { type WorkbenchSettings } from "@/lib/settings"
import { type SettingsTab } from "@/components/nav-user"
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
  onProvidersChange,
  onReload,
  onSettingsChange,
  apiStatus,
  onCheckConnection,
  sessionCount,
  saveStatus,
  onRestore,
  onExportJson,
  onExportCurrentMarkdown,
  onClearAllSessions,
}: ProviderSettingsProps & {
  open: boolean
  tab: SettingsTab
  onOpenChange: (open: boolean) => void
  onTabChange: (tab: SettingsTab) => void
  sessionCount: number
  saveStatus: "saved" | "saving" | "error"
  onRestore: (backup: StoredSession[]) => number
  onExportJson: () => void
  onExportCurrentMarkdown: () => void
  onClearAllSessions: () => void
}) {
  const { theme, setTheme } = useTheme()

  const [confirmClear, setConfirmClear] = React.useState(false)

  function patch(partial: Partial<WorkbenchSettings>) {
    onSettingsChange({ ...settings, ...partial })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="block gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <DialogTitle className="sr-only">工作台设置</DialogTitle>
        <DialogDescription className="sr-only">
          配置模型、权限与外观数据
        </DialogDescription>

        <div className="flex h-[660px] max-h-[86vh] w-full min-w-0 flex-col sm:flex-row">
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
          <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4 sm:p-6">
            {tab === "models" && (
              <ProviderSettings
                apiStatus={apiStatus}
                onCheckConnection={onCheckConnection}
                onProvidersChange={onProvidersChange}
                onReload={onReload}
                settings={settings}
                effectiveModels={effectiveModels}
                onSettingsChange={onSettingsChange}
              />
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
