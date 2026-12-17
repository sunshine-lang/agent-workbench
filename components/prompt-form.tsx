"use client"

import * as React from "react"
import {
  ArrowUpIcon,
  AtSignIcon,
  ChevronDownIcon,
  Code2Icon,
  FileTextIcon,
  LightbulbIcon,
  PaperclipIcon,
  PenToolIcon,
  PlusIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SquareIcon,
  UploadIcon,
  XIcon,
} from "lucide-react"

import { type GatewayModel, type ThinkingMode } from "@/lib/models"
import { ROLE_PRESETS } from "@/lib/settings"
import { type ChatUsageMetadata } from "@/tools"
import { ContextMeter } from "@/components/context-meter"
import { ModelSelect } from "@/components/model-select"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

export interface LocalAttachment {
  id: string
  name: string
  mediaType: string
  size: number
  kind: "image" | "text"
  data: string
}

const MAX_ATTACHMENTS = 5
const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5 MB
const MAX_TEXT_BYTES = 512 * 1024 // 512 KB

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "json",
  "csv",
  "html",
  "htm",
  "css",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "ts",
  "tsx",
  "py",
  "go",
  "rs",
  "java",
  "c",
  "cpp",
  "h",
  "sh",
  "bash",
  "zsh",
  "yml",
  "yaml",
  "toml",
  "xml",
  "sql",
  "log",
  "env",
  "ini",
])

const ROLE_ICONS: Record<string, React.ComponentType<{ className?: string }>> =
  {
    workbench: SparklesIcon,
    frontend: Code2Icon,
    writer: PenToolIcon,
    reviewer: ShieldCheckIcon,
  }

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isTextFile(file: File) {
  if (file.type.startsWith("text/")) return true
  if (
    file.type === "application/json" ||
    file.type === "application/xml" ||
    file.type === "application/javascript"
  ) {
    return true
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? ""
  return TEXT_EXTENSIONS.has(ext)
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ""))
    reader.onerror = () => reject(new Error("读取图片失败"))
    reader.readAsDataURL(file)
  })
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ""))
    reader.onerror = () => reject(new Error("读取文件失败"))
    reader.readAsText(file)
  })
}

export function PromptForm({
  models,
  model,
  onModelChange,
  thinkingMode = "auto",
  onThinkingModeChange,
  roleId = "workbench",
  onRoleChange,
  requireEditApproval = false,
  onRequireEditApprovalChange,
  planMode = false,
  onPlanModeChange,
  isBusy,
  workspaceFiles = [],
  attachedFiles = [],
  onAttachedFilesChange,
  contextUsage,
  contextLimit = 128_000,
  onSubmit,
  onStop,
}: {
  models: GatewayModel[]
  model: string
  onModelChange: (model: string) => void
  thinkingMode?: ThinkingMode
  onThinkingModeChange?: (mode: ThinkingMode) => void
  roleId?: string
  onRoleChange?: (roleId: string) => void
  requireEditApproval?: boolean
  onRequireEditApprovalChange?: (require: boolean) => void
  planMode?: boolean
  onPlanModeChange?: (plan: boolean) => void
  isBusy: boolean
  workspaceFiles?: string[]
  attachedFiles?: string[]
  onAttachedFilesChange?: (files: string[]) => void
  contextUsage?: ChatUsageMetadata
  contextLimit?: number
  onSubmit: (
    text: string,
    workspaceFiles: string[],
    localAttachments: LocalAttachment[]
  ) => void
  onStop: () => void
}) {
  const [input, setInput] = React.useState("")
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [mentionQuery, setMentionQuery] = React.useState<string | null>(null)
  const [activeIndex, setActiveIndex] = React.useState(0)
  const [localAttachments, setLocalAttachments] = React.useState<
    LocalAttachment[]
  >([])
  const [uploadError, setUploadError] = React.useState<string | null>(null)
  const [dragging, setDragging] = React.useState(false)

  const textareaRef = React.useRef<HTMLTextAreaElement>(null)
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const containerRef = React.useRef<HTMLDivElement>(null)

  const showMenu = pickerOpen || mentionQuery !== null
  const filterText = (mentionQuery ?? "").trim().toLowerCase()

  const candidates = React.useMemo(() => {
    return workspaceFiles.filter((filePath) =>
      filePath.toLowerCase().includes(filterText)
    )
  }, [workspaceFiles, filterText])

  React.useEffect(() => {
    setActiveIndex(0)
  }, [filterText, showMenu])

  React.useEffect(() => {
    if (!showMenu) return
    function handleOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setPickerOpen(false)
        setMentionQuery(null)
      }
    }
    document.addEventListener("mousedown", handleOutside)
    return () => document.removeEventListener("mousedown", handleOutside)
  }, [showMenu])

  async function ingestFiles(fileList: FileList | File[]) {
    setUploadError(null)
    const files = Array.from(fileList)
    if (files.length === 0) return

    const remaining = MAX_ATTACHMENTS - localAttachments.length
    if (remaining <= 0) {
      setUploadError(`单条消息最多上传 ${MAX_ATTACHMENTS} 个本地附件`)
      return
    }

    const nextItems: LocalAttachment[] = []
    for (const file of files.slice(0, remaining)) {
      if (file.type.startsWith("image/")) {
        if (file.size > MAX_IMAGE_BYTES) {
          setUploadError(`图片 ${file.name} 超过 5 MB 限制`)
          continue
        }
        try {
          const data = await readFileAsDataURL(file)
          nextItems.push({
            id: crypto.randomUUID(),
            name: file.name || "pasted-image.png",
            mediaType: file.type,
            size: file.size,
            kind: "image",
            data,
          })
        } catch {
          setUploadError(`读取图片 ${file.name} 失败`)
        }
      } else if (isTextFile(file)) {
        if (file.size > MAX_TEXT_BYTES) {
          setUploadError(`文件 ${file.name} 超过 512 KB 限制`)
          continue
        }
        try {
          const data = await readFileAsText(file)
          nextItems.push({
            id: crypto.randomUUID(),
            name: file.name,
            mediaType: file.type || "text/plain",
            size: file.size,
            kind: "text",
            data,
          })
        } catch {
          setUploadError(`读取文件 ${file.name} 失败`)
        }
      } else {
        setUploadError(`暂不支持 ${file.name}（仅支持图片或常见文本/代码文件）`)
      }
    }

    if (nextItems.length > 0) {
      setLocalAttachments((prev) => [...prev, ...nextItems])
    }
  }

  function attachWorkspaceFile(filePath: string) {
    if (!attachedFiles.includes(filePath)) {
      onAttachedFilesChange?.([...attachedFiles, filePath])
    }
    if (mentionQuery !== null && textareaRef.current) {
      const el = textareaRef.current
      const cursor = el.selectionStart ?? input.length
      const before = input.slice(0, cursor)
      const after = input.slice(cursor)
      const replacedBefore = before.replace(/@[^\s@]*$/, "")
      setInput(replacedBefore + after)
      requestAnimationFrame(() => {
        el.focus()
        el.setSelectionRange(replacedBefore.length, replacedBefore.length)
      })
    }
    setMentionQuery(null)
    setPickerOpen(false)
  }

  function removeWorkspaceFile(filePath: string) {
    onAttachedFilesChange?.(attachedFiles.filter((f) => f !== filePath))
  }

  function removeLocalAttachment(id: string) {
    setLocalAttachments((prev) => prev.filter((item) => item.id !== id))
  }

  function handleChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value
    setInput(value)
    const cursor = event.target.selectionStart ?? value.length
    const before = value.slice(0, cursor)
    const match = before.match(/(?:^|\s)@([^\s@]*)$/)
    if (match) {
      setMentionQuery(match[1])
    } else {
      setMentionQuery(null)
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items
    if (!items) return
    const pastedFiles: File[] = []
    for (const item of Array.from(items)) {
      if (item.kind === "file") {
        const file = item.getAsFile()
        if (file) pastedFiles.push(file)
      }
    }
    if (pastedFiles.length > 0) {
      event.preventDefault()
      void ingestFiles(pastedFiles)
    }
  }

  const canSend =
    !isBusy && (input.trim().length > 0 || localAttachments.length > 0)

  function handleSubmit(event?: React.FormEvent) {
    event?.preventDefault()
    if (!canSend) return
    const text = input.trim()
    onSubmit(text, attachedFiles, localAttachments)
    setInput("")
    onAttachedFilesChange?.([])
    setLocalAttachments([])
    setUploadError(null)
    setPickerOpen(false)
    setMentionQuery(null)
  }

  const permissionValue = planMode
    ? "plan"
    : requireEditApproval
      ? "strict"
      : "default"

  const permissionLabel =
    permissionValue === "plan"
      ? "计划模式"
      : permissionValue === "strict"
        ? "严格审批"
        : "默认权限"

  function handlePermissionChange(next: string) {
    if (next === "plan") {
      onPlanModeChange?.(true)
    } else if (next === "strict") {
      onPlanModeChange?.(false)
      onRequireEditApprovalChange?.(true)
    } else {
      onPlanModeChange?.(false)
      onRequireEditApprovalChange?.(false)
    }
  }

  const activeRole = ROLE_PRESETS.find((r) => r.id === roleId)
  const showTopBar =
    attachedFiles.length > 0 ||
    localAttachments.length > 0 ||
    planMode ||
    (roleId !== "workbench" && Boolean(activeRole))

  return (
    <div
      ref={containerRef}
      className="relative"
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (e.dataTransfer.files?.length) {
          void ingestFiles(e.dataTransfer.files)
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.txt,.md,.markdown,.json,.csv,.html,.htm,.css,.js,.jsx,.ts,.tsx,.py,.go,.rs,.java,.sh,.yml,.yaml,.xml,.sql,.log"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void ingestFiles(e.target.files)
          }
          e.target.value = ""
        }}
      />

      {showMenu && (
        <div className="bg-popover text-popover-foreground ring-foreground/10 absolute right-0 bottom-full left-0 z-40 mb-2 max-h-56 overflow-y-auto rounded-2xl p-1.5 shadow-lg ring-1">
          <div className="text-muted-foreground flex items-center justify-between px-2 py-1 text-xs">
            <span>引用工作区文件（最多附带 5 个）</span>
            <span className="font-mono text-[11px]">↑↓ 选择 · Enter 确认</span>
          </div>
          {candidates.length === 0 ? (
            <p className="text-muted-foreground px-2 py-3 text-center text-xs">
              没有匹配的工作区文件
            </p>
          ) : (
            candidates.map((filePath, index) => {
              const attached = attachedFiles.includes(filePath)
              return (
                <button
                  key={filePath}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    attachWorkspaceFile(filePath)
                  }}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs",
                    index === activeIndex && "bg-muted font-medium"
                  )}
                >
                  <FileTextIcon className="size-3.5 shrink-0 opacity-60" />
                  <span className="min-w-0 flex-1 truncate font-mono">
                    {filePath}
                  </span>
                  {attached && (
                    <span className="text-muted-foreground text-[11px]">
                      已引用
                    </span>
                  )}
                </button>
              )
            })
          )}
        </div>
      )}

      {uploadError && (
        <div className="text-destructive mb-1.5 flex items-center justify-between px-1 text-xs">
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="opacity-70 hover:opacity-100"
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <InputGroup
          className={cn(
            "relative rounded-3xl transition-all",
            dragging && "ring-primary ring-2"
          )}
        >
          {dragging && (
            <div className="bg-background/90 pointer-events-none absolute inset-0 z-30 flex items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-primary text-xs font-medium">
              <UploadIcon className="size-4" />
              松开即可添加本地图片或文本文件
            </div>
          )}

          {showTopBar && (
            <InputGroupAddon
              align="block-start"
              className="flex-wrap gap-1.5 border-b px-3.5 py-2"
            >
              {planMode && (
                <Badge
                  variant="secondary"
                  className="gap-1 rounded-full py-0.5 pr-1.5 pl-2 text-xs font-normal"
                >
                  <LightbulbIcon className="size-3 text-amber-500" />
                  <span>计划模式</span>
                  <button
                    type="button"
                    aria-label="退出计划模式"
                    onClick={() => onPlanModeChange?.(false)}
                    className="hover:text-destructive ml-0.5 opacity-60 hover:opacity-100"
                  >
                    <XIcon className="size-3" />
                  </button>
                </Badge>
              )}

              {roleId !== "workbench" && activeRole && (
                <Badge
                  variant="outline"
                  className="gap-1 rounded-full py-0.5 pr-1.5 pl-2 text-xs font-normal"
                >
                  <SparklesIcon className="size-3 opacity-70" />
                  <span>{activeRole.name}</span>
                  <button
                    type="button"
                    aria-label="恢复默认角色"
                    onClick={() => onRoleChange?.("workbench")}
                    className="hover:text-destructive ml-0.5 opacity-60 hover:opacity-100"
                  >
                    <XIcon className="size-3" />
                  </button>
                </Badge>
              )}

              {attachedFiles.map((filePath) => (
                <span
                  key={`ws:${filePath}`}
                  className="bg-muted text-foreground inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-xs"
                >
                  <FileTextIcon className="size-3 opacity-60" />
                  <span className="max-w-44 truncate">{filePath}</span>
                  <button
                    type="button"
                    aria-label={`移除 ${filePath}`}
                    onClick={() => removeWorkspaceFile(filePath)}
                    className="hover:text-destructive opacity-60 hover:opacity-100"
                  >
                    <XIcon className="size-3" />
                  </button>
                </span>
              ))}

              {localAttachments.map((att) =>
                att.kind === "image" ? (
                  <div
                    key={att.id}
                    className="group relative flex items-center gap-1.5 rounded-xl border bg-muted/40 p-1 pr-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={att.data}
                      alt={att.name}
                      className="size-9 rounded-lg object-cover"
                    />
                    <div className="min-w-0 max-w-28">
                      <div className="truncate text-[11px] font-medium">
                        {att.name}
                      </div>
                      <div className="text-muted-foreground text-[10px]">
                        {formatBytes(att.size)}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`移除 ${att.name}`}
                      onClick={() => removeLocalAttachment(att.id)}
                      className="hover:text-destructive ml-0.5 opacity-60 hover:opacity-100"
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <span
                    key={att.id}
                    className="bg-primary/10 text-foreground inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs"
                  >
                    <PaperclipIcon className="size-3 opacity-70" />
                    <span className="max-w-40 truncate font-mono">
                      {att.name}
                    </span>
                    <span className="text-muted-foreground text-[10px]">
                      {formatBytes(att.size)}
                    </span>
                    <button
                      type="button"
                      aria-label={`移除 ${att.name}`}
                      onClick={() => removeLocalAttachment(att.id)}
                      className="hover:text-destructive opacity-60 hover:opacity-100"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                )
              )}
            </InputGroupAddon>
          )}

          <InputGroupTextarea
            ref={textareaRef}
            placeholder={
              planMode
                ? "计划模式：描述你的目标，AI 会先给出分步方案而不改动文件…"
                : "输入消息，输入 @ 引用工作区文件，或拖拽 / 粘贴截图…"
            }
            className="px-4 pt-3.5 pb-2"
            value={input}
            onChange={handleChange}
            onPaste={handlePaste}
            onKeyDown={(event) => {
              if (
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === "u"
              ) {
                event.preventDefault()
                fileInputRef.current?.click()
                return
              }

              if (showMenu && candidates.length > 0) {
                if (event.key === "ArrowDown") {
                  event.preventDefault()
                  setActiveIndex((i) => (i + 1) % candidates.length)
                  return
                }
                if (event.key === "ArrowUp") {
                  event.preventDefault()
                  setActiveIndex(
                    (i) => (i - 1 + candidates.length) % candidates.length
                  )
                  return
                }
                if (
                  (event.key === "Enter" || event.key === "Tab") &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault()
                  attachWorkspaceFile(candidates[activeIndex] ?? candidates[0])
                  return
                }
                if (event.key === "Escape") {
                  event.preventDefault()
                  setPickerOpen(false)
                  setMentionQuery(null)
                  return
                }
              }

              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault()
                handleSubmit()
              }
            }}
          />

          <InputGroupAddon align="block-end" className="gap-1 px-2.5 pb-2.5">
            {/* Left: + grouped menu + Permission selector */}
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="添加文件、模式或技能"
                    className="text-muted-foreground hover:text-foreground rounded-full"
                  />
                }
              >
                <PlusIcon className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="start"
                sideOffset={8}
                className="w-72"
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel>添加</DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <PaperclipIcon className="size-4" />
                    <span>文件和图片</span>
                    <DropdownMenuShortcut>⌘U</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setPickerOpen(true)
                      setMentionQuery(null)
                    }}
                  >
                    <AtSignIcon className="size-4" />
                    <span>引用工作区文件</span>
                    <DropdownMenuShortcut>@</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  <DropdownMenuCheckboxItem
                    checked={planMode}
                    onCheckedChange={(checked) =>
                      onPlanModeChange?.(Boolean(checked))
                    }
                  >
                    <LightbulbIcon className="size-4" />
                    <div className="flex min-w-0 items-baseline gap-1.5">
                      <span className="shrink-0">计划模式</span>
                      <span className="text-muted-foreground truncate text-xs">
                        只规划不改文件
                      </span>
                    </div>
                  </DropdownMenuCheckboxItem>
                </DropdownMenuGroup>

                {onRoleChange && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>技能 / 角色</DropdownMenuLabel>
                      <DropdownMenuRadioGroup
                        value={roleId}
                        onValueChange={(next) => {
                          if (typeof next === "string") onRoleChange(next)
                        }}
                      >
                        {ROLE_PRESETS.map((preset) => {
                          const Icon = ROLE_ICONS[preset.id] ?? SparklesIcon
                          return (
                            <DropdownMenuRadioItem
                              key={preset.id}
                              value={preset.id}
                            >
                              <Icon className="size-4 shrink-0 opacity-75" />
                              <div className="flex min-w-0 items-baseline gap-1.5">
                                <span className="shrink-0 text-xs font-medium">
                                  {preset.name}
                                </span>
                                <span className="text-muted-foreground truncate text-[11px]">
                                  {preset.description}
                                </span>
                              </div>
                            </DropdownMenuRadioItem>
                          )
                        })}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuGroup>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label="切换执行权限模式"
                    className="text-muted-foreground hover:text-foreground h-7 gap-1 rounded-full px-2 text-xs font-normal"
                  />
                }
              >
                {permissionValue === "plan" ? (
                  <LightbulbIcon className="size-3.5 text-amber-500" />
                ) : permissionValue === "strict" ? (
                  <ShieldAlertIcon className="size-3.5 text-amber-600 dark:text-amber-400" />
                ) : (
                  <ShieldCheckIcon className="size-3.5" />
                )}
                <span>{permissionLabel}</span>
                <ChevronDownIcon className="size-3 opacity-70" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top"
                align="start"
                sideOffset={8}
                className="w-64"
              >
                <DropdownMenuGroup>
                  <DropdownMenuLabel>执行权限</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={permissionValue}
                    onValueChange={(next) => {
                      if (typeof next === "string") handlePermissionChange(next)
                    }}
                  >
                    <DropdownMenuRadioItem value="default">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium">默认权限</span>
                        <span className="text-muted-foreground text-[11px]">
                          自动读写文件，删除与命令需确认
                        </span>
                      </div>
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="strict">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium">严格审批</span>
                        <span className="text-muted-foreground text-[11px]">
                          写入、编辑、删除与命令均需确认
                        </span>
                      </div>
                    </DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="plan">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium">计划模式</span>
                        <span className="text-muted-foreground text-[11px]">
                          只读分析并出方案，不改动工作区
                        </span>
                      </div>
                    </DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Right: Context ring + Model/Thinking + Circular Send */}
            <div className="ml-auto flex items-center gap-0.5">
              <ContextMeter usage={contextUsage} limit={contextLimit} />
              <ModelSelect
                models={models}
                value={model}
                onValueChange={onModelChange}
                thinkingMode={thinkingMode}
                onThinkingModeChange={onThinkingModeChange}
              />

              {isBusy ? (
                <InputGroupButton
                  type="button"
                  size="icon-sm"
                  variant="outline"
                  aria-label="Stop generating"
                  className="ml-0.5 rounded-full"
                  onClick={onStop}
                >
                  <SquareIcon />
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  type="submit"
                  size="icon-sm"
                  variant="default"
                  aria-label="Send message"
                  className="ml-0.5 rounded-full"
                  disabled={!canSend}
                >
                  <ArrowUpIcon />
                </InputGroupButton>
              )}
            </div>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  )
}
