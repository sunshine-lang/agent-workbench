"use client"

import * as React from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  AtSignIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Code2Icon,
  EyeIcon,
  FileCode2Icon,
  FileDiffIcon,
  FilePlus2Icon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  PanelRightCloseIcon,
  PencilIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  SaveIcon,
  Trash2Icon,
} from "lucide-react"

import { compactDiffLines, computeLineDiff } from "@/lib/diff"
import { type WorkspaceTreeNode } from "@/lib/workspace-fs"
import { useHighlightedCode } from "@/hooks/use-highlighted-code"
import { MarkdownPre } from "@/components/markdown-code"
import { Button } from "@/components/ui/button"
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockLine,
} from "@/components/ui/code-block"
import { cn } from "@/lib/utils"

interface LoadedFile {
  path: string
  content: string
  size: number
  lines: number
  previousContent: string | null
}

type ViewMode = "preview" | "source" | "edit" | "diff"

function languageFromPath(filePath: string): string {
  const ext = filePath.split(".").pop()?.toLowerCase() ?? ""
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    mjs: "javascript",
    cjs: "javascript",
    json: "json",
    md: "markdown",
    markdown: "markdown",
    html: "html",
    htm: "html",
    css: "css",
    py: "python",
    sh: "bash",
    bash: "bash",
    yml: "yaml",
    yaml: "yaml",
    sql: "sql",
    go: "go",
    rs: "rust",
    xml: "xml",
  }
  return map[ext] ?? "text"
}

function isMarkdown(filePath: string) {
  return /\.(md|markdown)$/i.test(filePath)
}

function isHtml(filePath: string) {
  return /\.(html|htm)$/i.test(filePath)
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(1)} KB`
}

function findFirstFile(nodes: WorkspaceTreeNode[]): string | null {
  for (const node of nodes) {
    if (node.type === "file") return node.path
    if (node.children) {
      const found = findFirstFile(node.children)
      if (found) return found
    }
  }
  return null
}

function filterChangedTree(nodes: WorkspaceTreeNode[]): WorkspaceTreeNode[] {
  const result: WorkspaceTreeNode[] = []
  for (const node of nodes) {
    if (node.type === "file") {
      if (node.hasDiff) result.push(node)
    } else if (node.children) {
      const filteredChildren = filterChangedTree(node.children)
      if (filteredChildren.length > 0) {
        result.push({ ...node, children: filteredChildren })
      }
    }
  }
  return result
}

function countChangedFiles(nodes: WorkspaceTreeNode[]): number {
  let count = 0
  for (const node of nodes) {
    if (node.type === "file") {
      if (node.hasDiff) count++
    } else if (node.children) {
      count += countChangedFiles(node.children)
    }
  }
  return count
}

function HighlightedSource({
  content,
  language,
}: {
  content: string
  language: string
}) {
  const lines = useHighlightedCode(content, language)
  return (
    <CodeBlock size="sm" className="h-full rounded-none ring-0">
      <CodeBlockContent lineNumbers className="h-full">
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

function FileTreeItem({
  node,
  depth,
  selectedPath,
  onSelect,
  onDelete,
}: {
  node: WorkspaceTreeNode
  depth: number
  selectedPath: string | null
  onSelect: (path: string) => void
  onDelete: (path: string) => void
}) {
  const [open, setOpen] = React.useState(true)

  if (node.type === "directory") {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
          className="hover:bg-muted flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-xs font-medium"
        >
          {open ? (
            <ChevronDownIcon className="size-3.5 shrink-0 opacity-60" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0 opacity-60" />
          )}
          {open ? (
            <FolderOpenIcon className="size-3.5 shrink-0 opacity-70" />
          ) : (
            <FolderIcon className="size-3.5 shrink-0 opacity-70" />
          )}
          <span className="truncate">{node.name}</span>
        </button>
        {open &&
          node.children?.map((child) => (
            <FileTreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              onSelect={onSelect}
              onDelete={onDelete}
            />
          ))}
      </div>
    )
  }

  const isSelected = selectedPath === node.path

  return (
    <div
      style={{ paddingLeft: `${depth * 12 + 22}px` }}
      className={cn(
        "group hover:bg-muted flex items-center gap-1.5 rounded-md py-1 pr-2 text-xs",
        isSelected && "bg-muted font-medium"
      )}
    >
      <button
        type="button"
        onClick={() => onSelect(node.path)}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        {isMarkdown(node.name) ? (
          <FileTextIcon className="size-3.5 shrink-0 opacity-60" />
        ) : (
          <FileCode2Icon className="size-3.5 shrink-0 opacity-60" />
        )}
        <span className="truncate">{node.name}</span>
        {node.hasDiff && (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-mono text-[10px] tabular-nums">
            {typeof node.diffAdded === "number" && node.diffAdded > 0 && (
              <span className="text-emerald-600 dark:text-emerald-400">
                +{node.diffAdded}
              </span>
            )}
            {typeof node.diffRemoved === "number" && node.diffRemoved > 0 && (
              <span className="text-red-600 dark:text-red-400">
                -{node.diffRemoved}
              </span>
            )}
            {!node.diffAdded && !node.diffRemoved && (
              <span className="size-1.5 rounded-full bg-amber-500" />
            )}
          </span>
        )}
      </button>
      <button
        type="button"
        aria-label={`删除 ${node.path}`}
        onClick={() => onDelete(node.path)}
        className="opacity-0 group-hover:opacity-60 hover:!opacity-100"
      >
        <Trash2Icon className="size-3" />
      </button>
    </div>
  )
}

export function WorkspacePanel({
  tree,
  loadingTree,
  selectedPath,
  refreshKey,
  onSelectPath,
  onRefresh,
  onAttachFile,
  onCollapse,
}: {
  tree: WorkspaceTreeNode[]
  loadingTree: boolean
  selectedPath: string | null
  refreshKey: number
  onSelectPath: (path: string | null) => void
  onRefresh: () => void
  onAttachFile?: (path: string) => void
  onCollapse: () => void
}) {
  const [file, setFile] = React.useState<LoadedFile | null>(null)
  const [loadingFile, setLoadingFile] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [viewMode, setViewMode] = React.useState<ViewMode>("preview")
  const [treeFilter, setTreeFilter] = React.useState<"all" | "changed">("all")
  const [creating, setCreating] = React.useState(false)
  const [newPath, setNewPath] = React.useState("")

  // Inline editor state
  const [draft, setDraft] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const [savedNotice, setSavedNotice] = React.useState(false)
  const [reverting, setReverting] = React.useState(false)

  const prevPathRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!selectedPath && tree.length > 0) {
      const first = findFirstFile(tree)
      if (first) onSelectPath(first)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree])

  React.useEffect(() => {
    if (!selectedPath) {
      setFile(null)
      setDraft("")
      prevPathRef.current = null
      return
    }
    let cancelled = false
    const pathChanged = prevPathRef.current !== selectedPath
    prevPathRef.current = selectedPath
    setLoadingFile(true)
    fetch(`/api/workspace?path=${encodeURIComponent(selectedPath)}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        if (data.error) {
          setFile(null)
          setError(data.error)
          return
        }
        const loaded: LoadedFile = {
          path: data.path,
          content: data.content,
          size: data.size,
          lines: data.lines,
          previousContent: data.previousContent ?? null,
        }
        setFile(loaded)
        setDraft(loaded.content)
        setError(null)
        if (pathChanged) {
          setViewMode(
            treeFilter === "changed" && loaded.previousContent
              ? "diff"
              : isMarkdown(loaded.path) || isHtml(loaded.path)
                ? "preview"
                : "source"
          )
        } else if (viewMode === "diff" && !loaded.previousContent) {
          setViewMode(
            isMarkdown(loaded.path) || isHtml(loaded.path)
              ? "preview"
              : "source"
          )
        }
      })
      .catch(() => {
        if (!cancelled) setError("读取文件失败")
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPath, refreshKey])

  const isDirty = file !== null && draft !== file.content
  const hasDiff =
    file !== null &&
    file.previousContent !== null &&
    file.previousContent !== file.content

  const diffResult = React.useMemo(() => {
    if (!hasDiff || !file || file.previousContent === null) return null
    const raw = computeLineDiff(file.previousContent, file.content)
    return {
      added: raw.added,
      removed: raw.removed,
      lines: compactDiffLines(raw.lines, 4, 400),
    }
  }, [hasDiff, file])

  async function handleSave() {
    if (!file || saving || !isDirty) return
    setSaving(true)
    setError(null)
    try {
      const res = await fetch("/api/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: file.path, content: draft }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        setError(data.error ?? "保存失败")
        return
      }
      setSavedNotice(true)
      setTimeout(() => setSavedNotice(false), 1800)
      onRefresh()
    } catch {
      setError("保存请求失败")
    } finally {
      setSaving(false)
    }
  }

  async function handleRevert() {
    if (!file || !hasDiff || reverting) return
    setReverting(true)
    setError(null)
    try {
      const res = await fetch("/api/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: file.path, revert: true }),
      })
      const data = await res.json()
      if (!res.ok || data.error) {
        setError(data.error ?? "撤销失败")
        return
      }
      setViewMode(
        isMarkdown(file.path) || isHtml(file.path) ? "preview" : "source"
      )
      onRefresh()
    } catch {
      setError("撤销请求失败")
    } finally {
      setReverting(false)
    }
  }

  async function handleCreateFile(e: React.FormEvent) {
    e.preventDefault()
    const target = newPath.trim()
    if (!target) return
    const res = await fetch("/api/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: target, content: "" }),
    })
    const data = await res.json()
    if (data.error) {
      setError(data.error)
      return
    }
    setCreating(false)
    setNewPath("")
    onSelectPath(data.path)
    setViewMode("edit")
    onRefresh()
  }

  async function handleDelete(targetPath: string) {
    await fetch(`/api/workspace?path=${encodeURIComponent(targetPath)}`, {
      method: "DELETE",
    })
    if (selectedPath === targetPath) {
      onSelectPath(null)
    }
    onRefresh()
  }

  const canPreview = file ? isMarkdown(file.path) || isHtml(file.path) : false
  const changedCount = React.useMemo(() => countChangedFiles(tree), [tree])
  const visibleTree = React.useMemo(
    () => (treeFilter === "changed" ? filterChangedTree(tree) : tree),
    [tree, treeFilter]
  )

  return (
    <aside className="bg-muted/20 hidden w-96 shrink-0 flex-col border-l lg:flex xl:w-[460px]">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <FolderOpenIcon className="size-4 shrink-0 opacity-70" />
          <span className="truncate text-sm font-medium">工作区</span>
          <span className="text-muted-foreground text-xs">workspace/</span>
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="新建文件"
            onClick={() => setCreating((v) => !v)}
          >
            <FilePlus2Icon />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="刷新文件"
            onClick={onRefresh}
          >
            <RefreshCwIcon className={cn(loadingTree && "animate-spin")} />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="收起工作区"
            onClick={onCollapse}
          >
            <PanelRightCloseIcon />
          </Button>
        </div>
      </div>

      {creating && (
        <form onSubmit={handleCreateFile} className="flex gap-1.5 border-b p-2">
          <input
            autoFocus
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="例如 notes/todo.md"
            className="bg-background min-w-0 flex-1 rounded-md border px-2 py-1 text-xs outline-none"
          />
          <Button type="submit" size="xs" variant="secondary">
            创建
          </Button>
        </form>
      )}

      <div className="flex items-center justify-between border-b px-2.5 py-1.5">
        <div className="bg-muted flex rounded-lg p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setTreeFilter("all")}
            className={cn(
              "rounded-md px-2 py-0.5 transition-colors",
              treeFilter === "all"
                ? "bg-background font-medium shadow-xs"
                : "text-muted-foreground"
            )}
          >
            全部文件
          </button>
          <button
            type="button"
            onClick={() => setTreeFilter("changed")}
            className={cn(
              "flex items-center gap-1 rounded-md px-2 py-0.5 transition-colors",
              treeFilter === "changed"
                ? "bg-background font-medium shadow-xs"
                : "text-muted-foreground"
            )}
          >
            <span>已变更</span>
            {changedCount > 0 && (
              <span className="bg-amber-500/15 text-amber-700 dark:text-amber-300 rounded-full px-1.5 font-mono text-[10px]">
                {changedCount}
              </span>
            )}
          </button>
        </div>
        {changedCount > 0 && treeFilter === "changed" && (
          <span className="text-muted-foreground text-[11px]">
            点击文件查看 Diff
          </span>
        )}
      </div>

      <div className="max-h-48 min-h-24 overflow-y-auto border-b p-2">
        {visibleTree.length === 0 ? (
          <p className="text-muted-foreground px-2 py-4 text-center text-xs">
            {treeFilter === "changed"
              ? "本次会话暂无已变更文件"
              : "工作区暂无文件，试试让 AI 帮你创建一个"}
          </p>
        ) : (
          visibleTree.map((node) => (
            <FileTreeItem
              key={node.path}
              node={node}
              depth={0}
              selectedPath={selectedPath}
              onSelect={(nextPath) => {
                onSelectPath(nextPath)
                if (treeFilter === "changed") {
                  setViewMode("diff")
                }
              }}
              onDelete={handleDelete}
            />
          ))
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        {error && (
          <div className="text-destructive border-b px-3 py-1.5 text-xs">
            {error}
          </div>
        )}

        {file ? (
          <>
            <div className="bg-background/60 flex flex-col gap-1.5 border-b px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-mono text-xs font-medium">
                    {file.path}
                  </span>
                  {isDirty && (
                    <span
                      title="有未保存修改"
                      className="size-1.5 shrink-0 rounded-full bg-blue-500"
                    />
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {onAttachFile && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      aria-label="引用到对话"
                      onClick={() => onAttachFile(file.path)}
                    >
                      <AtSignIcon data-icon="inline-start" />
                      引用
                    </Button>
                  )}
                  <CodeBlockCopyButton
                    value={viewMode === "edit" ? draft : file.content}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="bg-muted flex rounded-lg p-0.5">
                  {canPreview && (
                    <button
                      type="button"
                      onClick={() => setViewMode("preview")}
                      className={cn(
                        "flex items-center gap-1 rounded-md px-2 py-0.5 text-xs",
                        viewMode === "preview"
                          ? "bg-background font-medium shadow-xs"
                          : "text-muted-foreground"
                      )}
                    >
                      <EyeIcon className="size-3" />
                      预览
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setViewMode("source")}
                    className={cn(
                      "flex items-center gap-1 rounded-md px-2 py-0.5 text-xs",
                      viewMode === "source"
                        ? "bg-background font-medium shadow-xs"
                        : "text-muted-foreground"
                    )}
                  >
                    <Code2Icon className="size-3" />
                    源码
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("edit")}
                    className={cn(
                      "flex items-center gap-1 rounded-md px-2 py-0.5 text-xs",
                      viewMode === "edit"
                        ? "bg-background font-medium shadow-xs"
                        : "text-muted-foreground"
                    )}
                  >
                    <PencilIcon className="size-3" />
                    编辑
                  </button>
                  {hasDiff && diffResult && (
                    <button
                      type="button"
                      onClick={() => setViewMode("diff")}
                      className={cn(
                        "flex items-center gap-1 rounded-md px-2 py-0.5 text-xs",
                        viewMode === "diff"
                          ? "bg-background font-medium shadow-xs"
                          : "text-muted-foreground"
                      )}
                    >
                      <FileDiffIcon className="size-3" />
                      变更
                      <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                        +{diffResult.added}
                      </span>
                      <span className="font-mono text-[10px] text-red-600 dark:text-red-400">
                        -{diffResult.removed}
                      </span>
                    </button>
                  )}
                </div>

                <span className="text-muted-foreground shrink-0 text-[11px]">
                  {file.lines} 行 · {formatBytes(file.size)}
                </span>
              </div>
            </div>

            {viewMode === "edit" && (
              <div className="bg-muted/30 flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
                <span className="text-muted-foreground">
                  {savedNotice ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <CheckIcon className="size-3" />
                      已保存
                    </span>
                  ) : isDirty ? (
                    "有未保存修改（⌘S / Ctrl+S 保存）"
                  ) : (
                    "可直接在下方编辑并保存"
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  {isDirty && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setDraft(file.content)}
                    >
                      放弃
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="default"
                    size="xs"
                    disabled={!isDirty || saving}
                    onClick={handleSave}
                  >
                    <SaveIcon data-icon="inline-start" />
                    {saving ? "保存中…" : "保存"}
                  </Button>
                </div>
              </div>
            )}

            {viewMode === "diff" && hasDiff && diffResult && (
              <div className="bg-muted/30 flex items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
                <span className="inline-flex items-center gap-2 font-mono">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    +{diffResult.added} 行新增
                  </span>
                  <span className="text-red-600 dark:text-red-400">
                    -{diffResult.removed} 行删除
                  </span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={reverting}
                  onClick={handleRevert}
                >
                  <RotateCcwIcon data-icon="inline-start" />
                  {reverting ? "撤销中…" : "撤销修改"}
                </Button>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-auto">
              {loadingFile ? (
                <p className="text-muted-foreground p-4 text-xs">加载中...</p>
              ) : viewMode === "edit" ? (
                <textarea
                  value={draft}
                  spellCheck={false}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                      e.preventDefault()
                      handleSave()
                      return
                    }
                    if (e.key === "Tab") {
                      e.preventDefault()
                      const el = e.currentTarget
                      const start = el.selectionStart
                      const end = el.selectionEnd
                      const next =
                        draft.slice(0, start) + "  " + draft.slice(end)
                      setDraft(next)
                      requestAnimationFrame(() => {
                        el.selectionStart = el.selectionEnd = start + 2
                      })
                    }
                  }}
                  className="bg-background text-foreground h-full w-full resize-none p-4 font-mono text-xs leading-relaxed outline-none"
                />
              ) : viewMode === "diff" && diffResult ? (
                <CodeBlock size="sm" className="h-full rounded-none ring-0">
                  <CodeBlockContent wrap className="h-full">
                    {diffResult.lines.map((line, index) =>
                      line.type === "separator" ? (
                        <span
                          key={index}
                          className="text-muted-foreground/70 -mx-3 my-1 block bg-foreground/[0.03] px-3 py-0.5 text-center font-sans text-[11px] select-none"
                        >
                          {line.text}
                        </span>
                      ) : (
                        <CodeBlockLine
                          key={index}
                          variant={
                            line.type === "added"
                              ? "added"
                              : line.type === "removed"
                                ? "removed"
                                : "default"
                          }
                          className={
                            line.type === "added"
                              ? "bg-emerald-500/12 text-emerald-950 after:text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-100 dark:after:text-emerald-400"
                              : line.type === "removed"
                                ? "bg-red-500/12 text-red-950 after:text-red-600 dark:bg-red-500/15 dark:text-red-100 dark:after:text-red-400"
                                : undefined
                          }
                        >
                          {line.text}
                        </CodeBlockLine>
                      )
                    )}
                  </CodeBlockContent>
                </CodeBlock>
              ) : canPreview && viewMode === "preview" ? (
                isHtml(file.path) ? (
                  <iframe
                    title={file.path}
                    srcDoc={file.content}
                    sandbox="allow-scripts"
                    className="h-full w-full border-0 bg-white"
                  />
                ) : (
                  <div className="typeset typeset-docs p-4 text-sm">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{ pre: MarkdownPre }}
                    >
                      {file.content}
                    </ReactMarkdown>
                  </div>
                )
              ) : (
                <HighlightedSource
                  content={file.content}
                  language={languageFromPath(file.path)}
                />
              )}
            </div>
          </>
        ) : (
          <div className="text-muted-foreground flex flex-1 items-center justify-center p-6 text-center text-xs">
            在上方选择一个文件查看预览，或直接让 AI 在工作区里创建文件
          </div>
        )}
      </div>
    </aside>
  )
}
