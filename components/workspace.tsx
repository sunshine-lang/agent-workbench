"use client"

import * as React from "react"
import {
  LoaderIcon,
  MessageSquareIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PanelRightOpenIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react"

import { type GatewayModel } from "@/lib/models"
import {
  buildExtraSystemPrompt,
  DEFAULT_SETTINGS,
  getEffectiveModels,
  loadSettings,
  saveSettings,
  type WorkbenchSettings,
} from "@/lib/settings"
import { type WorkspaceTreeNode } from "@/lib/workspace-fs"
import { type ChatUIMessage } from "@/tools"
import { Chat } from "@/components/chat"
import {
  NavUser,
  type ApiStatus,
  type SettingsTab,
} from "@/components/nav-user"
import { SettingsDialog } from "@/components/settings-dialog"
import { WorkspacePanel } from "@/components/workspace-panel"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface Session {
  id: string
  title: string
  customTitle?: boolean
  pinned?: boolean
  updatedAt: number
  messages: ChatUIMessage[]
}

const STORAGE_KEY = "chat-sessions-v1"
const DAY = 24 * 60 * 60 * 1000

function newSession(): Session {
  return {
    id: crypto.randomUUID(),
    title: "新对话",
    updatedAt: Date.now(),
    messages: [],
  }
}

function titleOf(messages: ChatUIMessage[]) {
  const first = messages.find((m) => m.role === "user")
  const text = first?.parts.find((p) => p.type === "text")
  return text && "text" in text ? text.text.slice(0, 30) : "新对话"
}

function groupLabel(s: Session) {
  if (s.pinned) return "已置顶"
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  if (s.updatedAt >= startOfToday) return "今天"
  if (s.updatedAt >= startOfToday - DAY) return "昨天"
  if (s.updatedAt >= startOfToday - 7 * DAY) return "近 7 天"
  return "更早"
}

const GROUP_ORDER = ["已置顶", "今天", "昨天", "近 7 天", "更早"]

function collectFilePaths(nodes: WorkspaceTreeNode[]): string[] {
  const paths: string[] = []
  for (const node of nodes) {
    if (node.type === "file") {
      paths.push(node.path)
    } else if (node.children) {
      paths.push(...collectFilePaths(node.children))
    }
  }
  return paths
}

export function Workspace({ models }: { models: GatewayModel[] }) {
  const [sessions, setSessions] = React.useState<Session[]>([])
  const [activeId, setActiveId] = React.useState("")
  const [ready, setReady] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [collapsed, setCollapsed] = React.useState(false)
  const [rightCollapsed, setRightCollapsed] = React.useState(false)
  const [selectedFile, setSelectedFile] = React.useState<string | null>(null)
  const [workspaceRefresh, setWorkspaceRefresh] = React.useState(0)
  const [workspaceTree, setWorkspaceTree] = React.useState<WorkspaceTreeNode[]>([])
  const [loadingTree, setLoadingTree] = React.useState(false)
  const [attachedFiles, setAttachedFiles] = React.useState<string[]>([])
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [busyId, setBusyId] = React.useState<string | null>(null)
  const [settings, setSettings] =
    React.useState<WorkbenchSettings>(DEFAULT_SETTINGS)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const [settingsTab, setSettingsTab] = React.useState<SettingsTab>("models")
  const [apiStatus, setApiStatus] = React.useState<ApiStatus>({
    loading: true,
    configured: false,
    connected: false,
    provider: "SiliconFlow",
    baseURL: "https://api.siliconflow.cn/v1",
    workspaceRoot: "",
  })

  const checkConnection = React.useCallback(async () => {
    setApiStatus((prev) => ({ ...prev, loading: true }))
    try {
      const res = await fetch("/api/models?check=1")
      const data = await res.json()
      setApiStatus({
        loading: false,
        configured: Boolean(data.configured),
        connected: Boolean(data.connected),
        provider: String(data.provider ?? "SiliconFlow"),
        baseURL: String(data.baseURL ?? "https://api.siliconflow.cn/v1"),
        workspaceRoot: String(data.workspaceRoot ?? ""),
        error: typeof data.error === "string" ? data.error : undefined,
      })
    } catch {
      setApiStatus((prev) => ({
        ...prev,
        loading: false,
        connected: false,
        error: "无法连接本地服务检查 API 状态",
      }))
    }
  }, [])

  // Load saved sessions and settings from the browser once on mount.
  React.useEffect(() => {
    let saved: Session[] = []
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")
    } catch {}
    const list = saved.length ? saved : [newSession()]
    setSessions(list)
    setActiveId(list[0].id)
    setSettings(loadSettings())
    setReady(true)
    void checkConnection()
  }, [checkConnection])

  React.useEffect(() => {
    if (ready) saveSettings(settings)
  }, [settings, ready])

  React.useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
    } catch {
      // Ignore quota errors if large image attachments exceed browser localStorage limits.
    }
  }, [sessions, ready])

  React.useEffect(() => {
    let cancelled = false
    setLoadingTree(true)
    fetch("/api/workspace")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.files)) {
          setWorkspaceTree(data.files)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingTree(false)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceRefresh])

  const workspaceFiles = React.useMemo(
    () => collectFilePaths(workspaceTree),
    [workspaceTree]
  )

  const update = React.useCallback((id: string, patch: Partial<Session>) => {
    setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }, [])

  const handleMessages = React.useCallback(
    (id: string, messages: ChatUIMessage[]) => {
      if (messages.length === 0) return
      setSessions((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                messages,
                title: s.customTitle ? s.title : titleOf(messages),
                updatedAt: Date.now(),
              }
            : s
        )
      )
    },
    []
  )

  function createSession() {
    // Reuse the current empty session instead of piling up blank ones.
    const current = sessions.find((s) => s.id === activeId)
    if (current && current.messages.length === 0) return
    const s = newSession()
    setSessions((prev) => [s, ...prev])
    setActiveId(s.id)
  }

  function deleteSession(id: string) {
    const rest = sessions.filter((s) => s.id !== id)
    const list = rest.length ? rest : [newSession()]
    setSessions(list)
    if (id === activeId) setActiveId(list[0].id)
  }

  function downloadBlob(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }

  function exportSessionsJson() {
    downloadBlob(
      `workbench-sessions-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(sessions, null, 2),
      "application/json"
    )
  }

  function exportCurrentMarkdown() {
    if (!active) return
    const lines: string[] = [`# ${active.title}`, ""]
    for (const msg of active.messages) {
      lines.push(msg.role === "user" ? "## 用户" : "## 助手", "")
      for (const part of msg.parts) {
        if (part.type === "text" && part.text.trim()) {
          lines.push(part.text.trim(), "")
        }
      }
    }
    const safeTitle = active.title.replace(/[^\w\u4e00-\u9fa5-]+/g, "_") || "chat"
    downloadBlob(`${safeTitle}.md`, lines.join("\n"), "text/markdown;charset=utf-8")
  }

  function clearAllSessions() {
    const fresh = newSession()
    setSessions([fresh])
    setActiveId(fresh.id)
  }

  const effectiveModels = React.useMemo(
    () => getEffectiveModels(models, settings),
    [models, settings]
  )
  const extraSystemPrompt = React.useMemo(
    () => buildExtraSystemPrompt(settings),
    [settings]
  )

  const active = sessions.find((s) => s.id === activeId)

  const filtered = sessions
    .filter((s) => s.title.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const groups = GROUP_ORDER.map((label) => ({
    label,
    items: filtered.filter((s) => groupLabel(s) === label),
  })).filter((g) => g.items.length > 0)

  return (
    <div className="flex min-h-0 flex-1">
      {!collapsed && (
        <aside className="bg-muted/30 hidden w-64 shrink-0 flex-col gap-2 border-r p-3 md:flex">
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={createSession}>
              <PlusIcon data-icon="inline-start" />
              新建会话
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="收起侧边栏"
              onClick={() => setCollapsed(true)}
            >
              <PanelLeftCloseIcon />
            </Button>
          </div>

          <div className="relative">
            <SearchIcon className="absolute top-2.5 left-2 size-4 opacity-50" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索会话"
              className="bg-background w-full rounded-md border py-1.5 pr-2 pl-8 text-sm outline-none"
            />
          </div>

          <nav className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
            {groups.length === 0 && (
              <p className="text-muted-foreground px-2 text-sm">没有匹配的会话</p>
            )}
            {groups.map((g) => (
              <div key={g.label} className="flex flex-col gap-1">
                <div className="text-muted-foreground px-2 text-xs">
                  {g.label}
                </div>
                {g.items.map((s) => (
                  <div
                    key={s.id}
                    className={cn(
                      "group hover:bg-muted flex items-center gap-2 rounded-md px-2 py-1.5 text-sm",
                      s.id === activeId && "bg-muted font-medium"
                    )}
                  >
                    {editingId === s.id ? (
                      <input
                        autoFocus
                        defaultValue={s.title}
                        className="bg-background min-w-0 flex-1 rounded border px-1 outline-none"
                        onBlur={(e) => {
                          const v = e.target.value.trim()
                          if (v) update(s.id, { title: v, customTitle: true })
                          setEditingId(null)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") e.currentTarget.blur()
                          if (e.key === "Escape") setEditingId(null)
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                        onClick={() => setActiveId(s.id)}
                        onDoubleClick={() => setEditingId(s.id)}
                      >
                        {busyId === s.id ? (
                          <LoaderIcon className="size-4 shrink-0 animate-spin" />
                        ) : s.pinned ? (
                          <PinIcon className="size-4 shrink-0 opacity-60" />
                        ) : (
                          <MessageSquareIcon className="size-4 shrink-0 opacity-60" />
                        )}
                        <span className="truncate">{s.title}</span>
                      </button>
                    )}
                    <div className="flex gap-1 opacity-0 group-hover:opacity-70">
                      <button
                        type="button"
                        aria-label="置顶"
                        onClick={() => update(s.id, { pinned: !s.pinned })}
                      >
                        <PinIcon className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="重命名"
                        onClick={() => setEditingId(s.id)}
                      >
                        <PencilIcon className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="删除会话"
                        onClick={() => deleteSession(s.id)}
                      >
                        <Trash2Icon className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </nav>

          <NavUser
            userName={settings.userName}
            apiStatus={apiStatus}
            onOpenSettings={(nextTab) => {
              if (nextTab) setSettingsTab(nextTab)
              setSettingsOpen(true)
            }}
          />
        </aside>
      )}
      <main className="relative flex min-w-0 flex-1 flex-col">
        {collapsed && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="展开侧边栏"
            className="absolute top-2 left-2 z-10"
            onClick={() => setCollapsed(false)}
          >
            <PanelLeftOpenIcon />
          </Button>
        )}
        {rightCollapsed && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="展开工作区"
            className="absolute top-2 right-2 z-10 hidden lg:inline-flex"
            onClick={() => setRightCollapsed(false)}
          >
            <PanelRightOpenIcon />
          </Button>
        )}
        {ready && active && (
          <Chat
            key={active.id}
            id={active.id}
            models={effectiveModels}
            initialMessages={active.messages}
            onMessagesChange={(m) => handleMessages(active.id, m)}
            onBusyChange={(busy) =>
              setBusyId((cur) => (busy ? active.id : cur === active.id ? null : cur))
            }
            onOpenFile={(path) => {
              setSelectedFile(path)
              setRightCollapsed(false)
            }}
            onWorkspaceChange={(writtenPath) => {
              setWorkspaceRefresh((n) => n + 1)
              if (writtenPath) {
                setSelectedFile(writtenPath)
                setRightCollapsed(false)
              }
            }}
            workspaceFiles={workspaceFiles}
            attachedFiles={attachedFiles}
            onAttachedFilesChange={setAttachedFiles}
            temperature={settings.temperature}
            extraSystemPrompt={extraSystemPrompt}
            roleId={settings.roleId}
            onRoleChange={(nextRoleId) =>
              setSettings((prev) => ({ ...prev, roleId: nextRoleId }))
            }
            requireEditApproval={settings.requireEditApproval}
            onRequireEditApprovalChange={(nextRequire) =>
              setSettings((prev) => ({
                ...prev,
                requireEditApproval: nextRequire,
              }))
            }
          />
        )}
      </main>
      {!rightCollapsed && (
        <WorkspacePanel
          tree={workspaceTree}
          loadingTree={loadingTree}
          selectedPath={selectedFile}
          refreshKey={workspaceRefresh}
          onSelectPath={setSelectedFile}
          onRefresh={() => setWorkspaceRefresh((n) => n + 1)}
          onAttachFile={(filePath) => {
            setAttachedFiles((prev) =>
              prev.includes(filePath) ? prev : [...prev, filePath]
            )
          }}
          onCollapse={() => setRightCollapsed(true)}
        />
      )}
      <SettingsDialog
        open={settingsOpen}
        tab={settingsTab}
        onOpenChange={setSettingsOpen}
        onTabChange={setSettingsTab}
        baseModels={models}
        settings={settings}
        onSettingsChange={setSettings}
        apiStatus={apiStatus}
        onCheckConnection={checkConnection}
        sessionCount={sessions.length}
        onExportJson={exportSessionsJson}
        onExportCurrentMarkdown={exportCurrentMarkdown}
        onClearAllSessions={clearAllSessions}
      />
    </div>
  )
}
