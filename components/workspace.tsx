"use client"

import * as React from "react"
import {
  LoaderIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PanelRightOpenIcon,
  PencilIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react"

import {
  getDefaultModelId,
  getEffectiveModels,
  loadSettings,
  savePreference,
  saveSettings,
  type WorkbenchSettings,
} from "@/lib/settings"
import {
  mergeBackup,
  storedSession,
  withDraft,
  type Session,
  type SessionHistory,
  type StoredSession,
} from "@/lib/session-history"
import { type WorkspaceTreeNode } from "@/lib/workspace-fs"
import { modelWindow, type ModelWindows } from "@/lib/model-windows"
import { type GatewayModel } from "@/lib/models"
import { type ChatUIMessage } from "@/tools"
import { Chat } from "@/components/chat"
import {
  NavUser,
  type ApiStatus,
  type SettingsTab,
} from "@/components/nav-user"
import { SettingsDialog } from "@/components/settings-dialog"
import {
  downloadBlob,
  HistoryGate,
  HistoryWarning,
  useHistorySave,
} from "@/components/session-history"
import { WorkspacePanel } from "@/components/workspace-panel"
import { Button } from "@/components/ui/button"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import type {
  Layout,
  PanelImperativeHandle,
} from "react-resizable-panels"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar"

const WORKSPACE_WIDTH_KEY = "workbench-workspace-width"
const WORKSPACE_DEFAULT_WIDTH = "32%"
const DAY = 24 * 60 * 60 * 1000

function readWorkspaceWidth() {
  if (typeof window === "undefined") return WORKSPACE_DEFAULT_WIDTH
  try {
    const saved = window.localStorage.getItem(WORKSPACE_WIDTH_KEY)
    return saved && /^\d+(\.\d+)?%$/.test(saved) ? saved : WORKSPACE_DEFAULT_WIDTH
  } catch {
    return WORKSPACE_DEFAULT_WIDTH
  }
}

function newSession(modelId?: string): Session {
  return withDraft({
    id: crypto.randomUUID(),
    modelId,
    title: "新对话",
    updatedAt: Date.now(),
    messages: [],
  })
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

function compareSessions(a: Session, b: Session) {
  if (a.pinned && b.pinned) {
    return (b.pinnedAt ?? 0) - (a.pinnedAt ?? 0)
  }
  return b.updatedAt - a.updatedAt
}

function SessionSidebarToggle() {
  const { open, isMobile } = useSidebar()

  if (isMobile) {
    return (
      <div className="flex h-11 shrink-0 items-center px-2">
        <SidebarTrigger aria-label="打开会话列表" />
      </div>
    )
  }

  if (open) return null

  return (
    <SidebarTrigger
      aria-label="展开侧边栏"
      className="absolute top-3 left-3 z-10"
    />
  )
}

function SessionSidebar({
  query,
  onQueryChange,
  onCreate,
  groups,
  activeId,
  editingId,
  busyIds,
  onSelect,
  onRenameStart,
  onRenameCancel,
  onRenameCommit,
  onTogglePin,
  onDelete,
  userName,
  apiStatus,
  onOpenSettings,
}: {
  query: string
  onQueryChange: (value: string) => void
  onCreate: () => void
  groups: Array<{ label: string; items: Session[] }>
  activeId: string
  editingId: string | null
  busyIds: ReadonlySet<string>
  onSelect: (id: string) => void
  onRenameStart: (id: string) => void
  onRenameCancel: () => void
  onRenameCommit: (id: string, title: string) => void
  onTogglePin: (id: string, pinned: boolean) => void
  onDelete: (id: string) => void
  userName: string
  apiStatus: ApiStatus
  onOpenSettings: (tab?: SettingsTab) => void
}) {
  const { isMobile, setOpenMobile } = useSidebar()

  function closeIfMobile() {
    if (isMobile) setOpenMobile(false)
  }

  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => {
              onCreate()
              closeIfMobile()
            }}
          >
            <PlusIcon data-icon="inline-start" />
            新建会话
          </Button>
          <SidebarTrigger aria-label="收起侧边栏" />
        </div>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-2 left-2.5 size-4 opacity-50" />
          <SidebarInput
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="搜索会话"
            aria-label="搜索会话"
            className="pl-8"
          />
        </div>
      </SidebarHeader>
      <SidebarContent>
        {groups.length === 0 && (
          <p className="px-4 py-2 text-sm text-sidebar-foreground/70">
            没有匹配的会话
          </p>
        )}
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((session) => (
                  <SidebarMenuItem key={session.id}>
                    {editingId === session.id ? (
                      <SidebarInput
                        autoFocus
                        defaultValue={session.title}
                        aria-label="会话标题"
                        onBlur={(event) =>
                          onRenameCommit(session.id, event.target.value)
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") event.currentTarget.blur()
                          if (event.key === "Escape") onRenameCancel()
                        }}
                      />
                    ) : (
                      <SidebarMenuButton
                        isActive={session.id === activeId}
                        onClick={() => {
                          onSelect(session.id)
                          closeIfMobile()
                        }}
                        onDoubleClick={() => onRenameStart(session.id)}
                      >
                        {busyIds.has(session.id) ? (
                          <LoaderIcon className="animate-spin" aria-label="正在生成" />
                        ) : session.pinned ? (
                          <PinIcon className="opacity-60" />
                        ) : (
                          <MessageSquareIcon className="opacity-60" />
                        )}
                        <span>{session.title}</span>
                        {session.id !== activeId && session.draft.hasContent() && (
                          <span className="text-muted-foreground text-xs">草稿</span>
                        )}
                      </SidebarMenuButton>
                    )}
                    {editingId !== session.id && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <SidebarMenuAction
                              showOnHover
                              aria-label="会话操作"
                            />
                          }
                        >
                          <MoreHorizontalIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="right" align="start">
                          <DropdownMenuItem
                            onClick={() =>
                              onTogglePin(session.id, !session.pinned)
                            }
                          >
                            <PinIcon />
                            {session.pinned ? "取消置顶" : "置顶"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => onRenameStart(session.id)}
                          >
                            <PencilIcon />
                            重命名
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => onDelete(session.id)}
                          >
                            <Trash2Icon />
                            删除
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarSeparator />
      <SidebarFooter>
        <NavUser
          className="border-t-0 p-0 pt-0"
          userName={userName}
          apiStatus={apiStatus}
          onOpenSettings={onOpenSettings}
        />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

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

export function Workspace() {
  return (
    <HistoryGate>
      {(history) => <LoadedWorkspace history={history} />}
    </HistoryGate>
  )
}

function LoadedWorkspace({ history }: { history: SessionHistory }) {
  const [settings, setSettings] = React.useState<WorkbenchSettings>(loadSettings)
  const defaultModelId = getDefaultModelId(settings)
  const [sessions, setSessions] = React.useState(() => {
    const initial = history.sessions
    return initial.length ? initial : [newSession(defaultModelId)]
  })
  const [activeId, setActiveId] = React.useState(sessions[0].id)
  const storage = useHistorySave(history, sessions)
  const [query, setQuery] = React.useState("")
  const [rightCollapsed, setRightCollapsed] = React.useState(true)
  const workspacePanelRef = React.useRef<PanelImperativeHandle | null>(null)

  const openWorkspace = React.useCallback(() => {
    setRightCollapsed(false)
    workspacePanelRef.current?.resize(readWorkspaceWidth())
  }, [])

  const closeWorkspace = React.useCallback(() => {
    workspacePanelRef.current?.collapse()
    setRightCollapsed(true)
  }, [])

  const onWorkspaceLayoutChange = React.useCallback((layout: Layout) => {
    const size = layout["workbench-workspace"]
    if (typeof size !== "number") return
    const collapsed = size < 1
    setRightCollapsed((prev) => (prev === collapsed ? prev : collapsed))
  }, [])

  const onWorkspaceLayoutChanged = React.useCallback(
    (layout: Layout, meta: { isUserInteraction: boolean; requestedLayout?: Layout }) => {
      if (!meta.isUserInteraction) return
      const size =
        meta.requestedLayout?.["workbench-workspace"] ??
        layout["workbench-workspace"]
      if (typeof size !== "number" || size < 1) return
      savePreference(WORKSPACE_WIDTH_KEY, `${size.toFixed(1)}%`)
    },
    []
  )

  React.useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)")
    const onChange = () => {
      if (!media.matches) closeWorkspace()
    }
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [closeWorkspace])
  const [selectedFile, setSelectedFile] = React.useState<string | null>(null)
  const [workspaceRefresh, setWorkspaceRefresh] = React.useState(0)
  const openFile = React.useCallback((path: string) => {
    setSelectedFile(path)
    openWorkspace()
  }, [openWorkspace])
  const refreshWorkspace = React.useCallback((removed?: string[]) => {
    if (removed?.length) {
      setSelectedFile((current) =>
        current &&
        removed.some(
          (file) => current === file || current.startsWith(file + "/")
        )
          ? null
          : current
      )
    }
    setWorkspaceRefresh((n) => n + 1)
  }, [])
  const [workspaceTree, setWorkspaceTree] = React.useState<WorkspaceTreeNode[]>(
    []
  )
  const [loadedRefresh, setLoadedRefresh] = React.useState<number | null>(null)
  const loadingTree = loadedRefresh !== workspaceRefresh
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [busyIds, setBusyIds] = React.useState(() => new Set<string>())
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

  const [modelWindows, setModelWindows] = React.useState<ModelWindows>({})
  const loadModels = React.useCallback((mode: "check" | "fetch") => {
    return fetch(`/api/models?${mode}=1`)
      .then((response) => response.json())
      .then((data) => {
        if (data.contextWindows) setModelWindows(data.contextWindows)
        return data
      })
  }, [])

  async function fetchRemoteModels(): Promise<GatewayModel[]> {
    const data = await loadModels("fetch")
    if (!data.connected || !Array.isArray(data.models)) {
      throw new Error(data.error ?? "拉取模型列表失败")
    }
    return data.models
  }

  const checkConnection = React.useCallback(() => {
    return loadModels("check")
      .then((data) => {
        setApiStatus({
          loading: false,
          configured: Boolean(data.configured),
          connected: Boolean(data.connected),
          provider: String(data.provider ?? "SiliconFlow"),
          baseURL: String(data.baseURL ?? "https://api.siliconflow.cn/v1"),
          workspaceRoot: String(data.workspaceRoot ?? ""),
          error: typeof data.error === "string" ? data.error : undefined,
        })
      })
      .catch(() => {
        setApiStatus((prev) => ({
          ...prev,
          loading: false,
          connected: false,
          error: "无法连接本地服务检查 API 状态",
        }))
      })
  }, [loadModels])

  React.useEffect(() => {
    void checkConnection()
  }, [checkConnection])

  React.useEffect(() => {
    saveSettings(settings)
  }, [settings])

  React.useEffect(() => {
    let cancelled = false
    fetch("/api/workspace")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.files)) {
          setWorkspaceTree(data.files)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadedRefresh(workspaceRefresh)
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
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...patch } : s))
    )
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

  const handleBusy = React.useCallback((id: string, busy: boolean) => {
    setBusyIds((prev) => {
      if (prev.has(id) === busy) return prev
      const next = new Set(prev)
      if (busy) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  function openModels() {
    setSettingsTab("models")
    setSettingsOpen(true)
  }

  function handleSettingsChange(next: WorkbenchSettings) {
    // Old chats without model metadata use the first entry. Remember which
    // one that was before removing it, without rewriting chats on startup.
    const first = settings.customModels[0]?.id
    if (first && first !== next.customModels[0]?.id) {
      setSessions((prev) =>
        prev.map((s) => (s.modelId ? s : { ...s, modelId: first }))
      )
    }
    setSettings(next)
  }

  function createSession() {
    const current = sessions.find((s) => s.id === activeId)
    if (
      current &&
      (current.modelId ?? settings.customModels[0]?.id) === defaultModelId &&
      current.messages.length === 0 &&
      !current.draft.hasContent() &&
      !busyIds.has(current.id)
    ) return
    const s = newSession(defaultModelId)
    setSessions((prev) => [s, ...prev])
    setActiveId(s.id)
  }

  function deleteSession(id: string) {
    handleBusy(id, false)
    const rest = sessions.filter((s) => s.id !== id)
    const list = rest.length ? rest : [newSession(defaultModelId)]
    setSessions(list)
    if (id === activeId) setActiveId(list[0].id)
  }

  function restoreSessions(backup: StoredSession[]) {
    const additions = mergeBackup(sessions, backup)
    if (!additions.length) return 0

    const first = sessions[0]
    const empty =
      sessions.length === 1 &&
      !first.messages.length &&
      !first.customTitle &&
      !first.pinned &&
      !first.draft.hasContent() &&
      !busyIds.has(first.id)
    setSessions((prev) => (empty ? additions : [...additions, ...prev]))
    if (empty) setActiveId(additions[0].id)
    setQuery("")
    return additions.length
  }

  function exportSessionsJson() {
    downloadBlob(
      `workbench-sessions-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(sessions.map(storedSession), null, 2),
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
    const safeTitle =
      active.title.replace(/[^\w\u4e00-\u9fa5-]+/g, "_") || "chat"
    downloadBlob(
      `${safeTitle}.md`,
      lines.join("\n"),
      "text/markdown;charset=utf-8"
    )
  }

  function clearAllSessions() {
    const fresh = newSession(defaultModelId)
    setBusyIds(new Set())
    setSessions([fresh])
    setActiveId(fresh.id)
  }

  const effectiveModels = React.useMemo(
    () => getEffectiveModels(settings).map((model) => ({
      ...model,
      contextWindow: modelWindow(model.id, modelWindows),
    })),
    [settings, modelWindows]
  )

  const active = sessions.find((s) => s.id === activeId)

  const filtered = sessions
    .filter((s) => s.title.toLowerCase().includes(query.trim().toLowerCase()))
    .sort(compareSessions)
  const groups = GROUP_ORDER.map((label) => ({
    label,
    items: filtered.filter((s) => groupLabel(s) === label),
  })).filter((g) => g.items.length > 0)

  return (
    <SidebarProvider className="h-svh min-h-0">
      <SessionSidebar
        query={query}
        onQueryChange={setQuery}
        onCreate={createSession}
        groups={groups}
        activeId={activeId}
        editingId={editingId}
        busyIds={busyIds}
        onSelect={setActiveId}
        onRenameStart={setEditingId}
        onRenameCancel={() => setEditingId(null)}
        onRenameCommit={(id, title) => {
          const next = title.trim()
          if (next) update(id, { title: next, customTitle: true })
          setEditingId(null)
        }}
        onTogglePin={(id, pinned) =>
          update(
            id,
            pinned
              ? { pinned: true, pinnedAt: Date.now() }
              : { pinned: false, pinnedAt: undefined }
          )
        }
        onDelete={deleteSession}
        userName={settings.userName}
        apiStatus={apiStatus}
        onOpenSettings={(nextTab) => {
          if (nextTab) setSettingsTab(nextTab)
          setSettingsOpen(true)
        }}
      />
      <SidebarInset className="min-h-0 overflow-hidden">
        {storage.problem && (
          <HistoryWarning
            problem={storage.problem}
            onRetry={storage.retry}
            onBackup={exportSessionsJson}
          />
        )}
        <ResizablePanelGroup
          id="workbench-split"
          orientation="horizontal"
          className="min-h-0 min-w-0 flex-1"
          onLayoutChange={onWorkspaceLayoutChange}
          onLayoutChanged={onWorkspaceLayoutChanged}
        >
          <ResizablePanel id="workbench-chat" minSize="40%" className="min-w-0">
            <div className="relative flex h-full min-h-0 min-w-0 flex-col">
              <SessionSidebarToggle />
              {rightCollapsed && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="展开工作区"
                  className="absolute top-2 right-2 z-10 hidden lg:inline-flex"
                  onClick={openWorkspace}
                >
                  <PanelRightOpenIcon />
                </Button>
              )}
              {sessions
                .filter((session) => session.id === activeId || busyIds.has(session.id))
                .map((session) => (
                  <Chat
                    key={session.id}
                    id={session.id}
                    modelPicker={{
                      models: effectiveModels,
                      value: session.modelId,
                      onValueChange: (modelId) => update(session.id, { modelId }),
                    }}
                    onOpenModelSettings={openModels}
                    initialMessages={session.messages}
                    active={session.id === activeId}
                    onMessagesChange={handleMessages}
                    onBusyChange={handleBusy}
                    onOpenFile={openFile}
                    onWorkspaceChange={refreshWorkspace}
                    workspaceFiles={workspaceFiles}
                    draft={session.draft}
                    permissionMode={settings.permissionMode}
                    onPermissionModeChange={(permissionMode) =>
                      setSettings((prev) => ({
                        ...prev,
                        permissionMode,
                      }))
                    }
                    planMode={settings.planMode}
                    onPlanModeChange={(planMode) =>
                      setSettings((prev) => ({
                        ...prev,
                        planMode,
                      }))
                    }
                  />
                ))}
            </div>
          </ResizablePanel>
          <ResizableHandle
            className="max-lg:hidden"
            aria-label="调整工作区宽度"
          />
          <ResizablePanel
            id="workbench-workspace"
            panelRef={workspacePanelRef}
            collapsible
            collapsedSize="0%"
            collapsedThreshold={280}
            defaultSize="0%"
            minSize={300}
            maxSize="50%"
            groupResizeBehavior="preserve-pixel-size"
            className="min-w-0"
            inert={rightCollapsed}
          >
            <WorkspacePanel
              tree={workspaceTree}
              loadingTree={loadingTree}
              selectedPath={selectedFile}
              refreshKey={workspaceRefresh}
              onSelectPath={setSelectedFile}
              onRefresh={refreshWorkspace}
              onAttachFile={(filePath) => active?.draft.attach(filePath)}
              onCollapse={closeWorkspace}
            />
          </ResizablePanel>
        </ResizablePanelGroup>
      </SidebarInset>
      <SettingsDialog
        open={settingsOpen}
        tab={settingsTab}
        onOpenChange={setSettingsOpen}
        onTabChange={setSettingsTab}
        settings={settings}
        effectiveModels={effectiveModels}
        onFetchModels={fetchRemoteModels}
        onSettingsChange={handleSettingsChange}
        apiStatus={apiStatus}
        onCheckConnection={() => {
          setApiStatus((prev) => ({ ...prev, loading: true }))
          return checkConnection()
        }}
        sessionCount={sessions.length}
        saveStatus={storage.problem ? "error" : storage.saving ? "saving" : "saved"}
        onRestore={restoreSessions}
        onExportJson={exportSessionsJson}
        onExportCurrentMarkdown={exportCurrentMarkdown}
        onClearAllSessions={clearAllSessions}
      />
    </SidebarProvider>
  )
}
