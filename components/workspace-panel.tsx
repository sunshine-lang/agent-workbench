"use client"

import * as React from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  AtSignIcon,
  EyeIcon,
  FileDiffIcon,
  FilePlus2Icon,
  FolderIcon,
  PanelRightCloseIcon,
  PlusIcon,
  RefreshCwIcon,
  XIcon,
} from "lucide-react"

import { compactDiffLines, computeLineDiff } from "@/lib/diff"
import { type WorkspaceTreeNode } from "@/lib/workspace-fs"
import { useHighlightedCode } from "@/hooks/use-highlighted-code"
import { MarkdownPre } from "@/components/markdown-code"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemContent,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
} from "@/components/ui/item"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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

type PaneKind = "new" | "files" | "changes" | "preview"

type Pane = {
  id: string
  kind: PaneKind
}

const PANE_LABEL: Record<PaneKind, string> = {
  new: "新标签页",
  files: "文件",
  changes: "变更",
  preview: "预览",
}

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
  const paneSeq = React.useRef(2)
  const [panes, setPanes] = React.useState<Pane[]>([{ id: "1", kind: "new" }])
  const [activeId, setActiveId] = React.useState("1")
  const [creating, setCreating] = React.useState(false)
  const [newPath, setNewPath] = React.useState("")

  const prevPathRef = React.useRef<string | null>(null)
  const revealedPathRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!selectedPath || revealedPathRef.current === selectedPath) return
    revealedPathRef.current = selectedPath
    const active = panes.find((pane) => pane.id === activeId)
    if (!active || active.kind === "files") return
    const filesPane = panes.find((pane) => pane.kind === "files")
    if (filesPane) {
      setActiveId(filesPane.id)
      return
    }
    setPanes((current) =>
      current.map((pane) =>
        pane.id === active.id ? { ...pane, kind: "files" } : pane
      )
    )
  }, [selectedPath, activeId, panes])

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
      prevPathRef.current = null
      return
    }
    let cancelled = false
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
        setError(null)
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
    openKind("files")
    onRefresh()
  }

  function openKind(kind: Exclude<PaneKind, "new">) {
    const existing = panes.find((pane) => pane.kind === kind)
    if (existing) {
      setActiveId(existing.id)
      return
    }
    const active = panes.find((pane) => pane.id === activeId)
    if (active?.kind === "new") {
      setPanes((current) =>
        current.map((pane) => (pane.id === active.id ? { ...pane, kind } : pane))
      )
      return
    }
    const created = { id: String(paneSeq.current++), kind }
    setPanes((current) => [...current, created])
    setActiveId(created.id)
  }

  function addPane() {
    const created = { id: String(paneSeq.current++), kind: "new" as const }
    setPanes((current) => [...current, created])
    setActiveId(created.id)
  }

  function closePane(id: string) {
    const index = panes.findIndex((pane) => pane.id === id)
    const next = panes.filter((pane) => pane.id !== id)
    if (next.length === 0) {
      const fresh = { id: String(paneSeq.current++), kind: "new" as const }
      setPanes([fresh])
      setActiveId(fresh.id)
      return
    }
    setPanes(next)
    if (id === activeId) {
      setActiveId(next[Math.max(0, index - 1)].id)
    }
  }

  const canPreview = file ? isMarkdown(file.path) || isHtml(file.path) : false
  const changedCount = React.useMemo(() => countChangedFiles(tree), [tree])
  const activeKind = panes.find((pane) => pane.id === activeId)?.kind

  return (
    <aside className="bg-muted/20 flex h-full min-h-0 w-full min-w-0 flex-col">
      <Tabs
        value={activeId}
        onValueChange={(value) => {
          if (typeof value === "string") setActiveId(value)
        }}
        className="min-h-0 flex-1 gap-0"
      >
        <div className="flex items-center gap-1 border-b px-2 py-1.5">
          <TabsList className="h-8 w-auto justify-start bg-transparent p-0">
            {panes.map((pane) => (
              <TabsTrigger
                key={pane.id}
                value={pane.id}
                className="h-7 max-w-36 flex-none gap-1 rounded-lg px-2 data-active:bg-muted dark:data-active:bg-muted"
              >
                <span className="truncate">{PANE_LABEL[pane.kind]}</span>
                <span
                  role="button"
                  aria-label={`关闭${PANE_LABEL[pane.kind]}`}
                  className="text-muted-foreground hover:text-foreground -me-1 rounded-full p-0.5"
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    closePane(pane.id)
                  }}
                >
                  <XIcon className="size-3" />
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="新标签页"
            onClick={addPane}
          >
            <PlusIcon />
          </Button>
          <div className="flex-1" />
          {activeKind === "files" && (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="新建文件"
                onClick={() => setCreating((value) => !value)}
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
            </>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="收起工作区"
            onClick={onCollapse}
          >
            <PanelRightCloseIcon />
          </Button>
        </div>

        {panes.map((pane) => (
          <TabsContent
            key={pane.id}
            value={pane.id}
            className="flex min-h-0 flex-col"
          >
            {pane.kind === "new" ? (
              <div className="flex flex-1 flex-col justify-center px-3">
                {(
                  [
                    ["files", "文件", FolderIcon],
                    ["changes", "变更", FileDiffIcon],
                    ["preview", "预览", EyeIcon],
                  ] as const
                ).map(([kind, label, Icon], index) => (
                  <div key={kind}>
                    {index > 0 && <ItemSeparator className="my-0" />}
                    <Item
                      render={<button type="button" />}
                      size="sm"
                      className="w-full cursor-pointer rounded-none px-2 text-left hover:bg-muted"
                      onClick={() => openKind(kind)}
                    >
                      <ItemMedia variant="icon">
                        <Icon />
                      </ItemMedia>
                      <ItemContent>
                        <ItemTitle className="font-normal">
                          {label}
                          {kind === "changes" && changedCount > 0
                            ? ` ${changedCount}`
                            : ""}
                        </ItemTitle>
                      </ItemContent>
                    </Item>
                  </div>
                ))}
              </div>
            ) : pane.kind === "files" ? (
              <>
                {creating && (
                  <form
                    onSubmit={handleCreateFile}
                    className="flex gap-1.5 border-b p-2"
                  >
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
                <FilePane>
                  <FileBody
                    file={file}
                    loading={loadingFile}
                    mode="source"
                    canPreview={canPreview}
                    diffResult={diffResult}
                    onAttachFile={onAttachFile}
                  />
                </FilePane>
              </>
            ) : pane.kind === "changes" ? (
              <FilePane>
                <FileBody
                  file={file}
                  loading={loadingFile}
                  mode="diff"
                  canPreview={canPreview}
                  diffResult={diffResult}
                  onAttachFile={onAttachFile}
                />
              </FilePane>
            ) : (
              <FileBody
                file={file}
                loading={loadingFile}
                mode="preview"
                canPreview={canPreview}
                diffResult={diffResult}
                onAttachFile={onAttachFile}
              />
            )}
          </TabsContent>
        ))}
      </Tabs>

      {error && (
        <div className="text-destructive border-t px-3 py-1.5 text-xs">{error}</div>
      )}
    </aside>
  )
}

function FilePane({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
  )
}

function FileBody({
  file,
  loading,
  mode,
  canPreview,
  diffResult,
  onAttachFile,
}: {
  file: LoadedFile | null
  loading: boolean
  mode: "source" | "diff" | "preview"
  canPreview: boolean
  diffResult: {
    added: number
    removed: number
    lines: Array<{ type: string; text: string }>
  } | null
  onAttachFile?: (path: string) => void
}) {
  if (loading) {
    return <p className="text-muted-foreground p-4 text-xs">加载中...</p>
  }
  if (!file) {
    return (
      <p className="text-muted-foreground p-6 text-center text-xs">
        选一个文件查看。要改内容，直接在对话里说。
      </p>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <span className="truncate font-mono text-xs font-medium">{file.path}</span>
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
          <CodeBlockCopyButton value={file.content} />
        </div>
      </div>
      <p className="text-muted-foreground border-b px-3 py-1 text-[11px]">
        {file.lines} 行 · {formatBytes(file.size)}
        {mode === "diff" && diffResult
          ? ` · +${diffResult.added} -${diffResult.removed}`
          : ""}
      </p>
      <div className="min-h-0 flex-1 overflow-auto">
        {mode === "diff" ? (
          diffResult ? (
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
                    >
                      {line.text}
                    </CodeBlockLine>
                  )
                )}
              </CodeBlockContent>
            </CodeBlock>
          ) : (
            <p className="text-muted-foreground p-4 text-xs">这个文件这次没有改动。</p>
          )
        ) : mode === "preview" && canPreview ? (
          isHtml(file.path) ? (
            <iframe
              title={file.path}
              srcDoc={file.content}
              sandbox="allow-scripts"
              className="h-full min-h-64 w-full border-0 bg-white"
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
        ) : mode === "preview" ? (
          <p className="text-muted-foreground p-4 text-xs">
            这个文件不能预览。到「文件夹」看源码。
          </p>
        ) : (
          <HighlightedSource
            content={file.content}
            language={languageFromPath(file.path)}
          />
        )}
      </div>
    </div>
  )
}
