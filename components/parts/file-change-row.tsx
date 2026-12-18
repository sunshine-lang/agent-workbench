"use client"

import { FilePenIcon, FilePlusIcon, Trash2Icon } from "lucide-react"

import { type DiffLine } from "@/lib/diff"
import { type ChatMessagePart } from "@/tools"
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockLine,
} from "@/components/ui/code-block"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"

export type FileChange = {
  path: string
  action: "created" | "edited" | "deleted"
  added?: number
  removed?: number
  diff?: DiffLine[]
}

const ACTION_LABEL = {
  created: "已新建",
  edited: "已编辑",
  deleted: "已删除",
} as const

export function fileChangesFromParts(parts: ChatMessagePart[]) {
  const byPath = new Map<string, FileChange>()
  for (const part of parts) {
    const change = fileChangeFromPart(part)
    if (change) byPath.set(change.path, change)
  }
  return [...byPath.values()]
}

export function fileChangeFromPart(part: ChatMessagePart): FileChange | null {
  if (part.type === "tool-write_file" && part.state === "output-available") {
    const output = part.output
    if (!output || "error" in output) return null
    return {
      path: output.path,
      action: output.action === "created" ? "created" : "edited",
      added: output.added,
      removed: output.removed,
      diff: output.diff,
    }
  }

  if (part.type === "tool-edit_file" && part.state === "output-available") {
    const output = part.output
    if (!output || "error" in output) return null
    return {
      path: output.path,
      action: "edited",
      added: output.added,
      removed: output.removed,
      diff: output.diff,
    }
  }

  if (part.type === "tool-delete_file" && part.state === "output-available") {
    const output = part.output
    if (!output.approved || !("deleted" in output)) return null
    return { path: output.deleted, action: "deleted" }
  }

  return null
}

export function ChangedFiles({
  files,
  onOpenFile,
}: {
  files: FileChange[]
  onOpenFile?: (path: string) => void
}) {
  if (files.length === 0) return null

  return (
    <Trace>
      {files.length > 1 && (
        <TraceLine>
          <TraceTitle>改了 {files.length} 个文件</TraceTitle>
        </TraceLine>
      )}
      {files.map((file) => (
        <FileChangeRow key={file.path} file={file} onOpenFile={onOpenFile} />
      ))}
    </Trace>
  )
}

export function FileChangeRow({
  file,
  onOpenFile,
}: {
  file: FileChange
  onOpenFile?: (path: string) => void
}) {
  const diff = file.diff?.filter((line) => line.type !== "separator") ?? []
  const hasDiff = diff.length > 0
  const canOpen = file.action !== "deleted" && Boolean(onOpenFile)
  const counts =
    typeof file.added === "number" || typeof file.removed === "number"

  const line = (
    <TraceLine>
      <TraceIcon>
        {file.action === "created" ? (
          <FilePlusIcon />
        ) : file.action === "deleted" ? (
          <Trash2Icon />
        ) : (
          <FilePenIcon />
        )}
      </TraceIcon>
      <TraceTitle>
        {ACTION_LABEL[file.action]} {file.path}
      </TraceTitle>
      {counts && (
        <TraceDescription className="font-mono">
          {typeof file.added === "number" && (
            <span className="text-emerald-600 dark:text-emerald-400">
              +{file.added}
            </span>
          )}
          {typeof file.added === "number" && typeof file.removed === "number"
            ? " "
            : null}
          {typeof file.removed === "number" && (
            <span className="text-red-600 dark:text-red-400">
              −{file.removed}
            </span>
          )}
        </TraceDescription>
      )}
    </TraceLine>
  )

  const opener = canOpen ? (
    <button
      type="button"
      className="min-w-0 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      aria-label={`在侧边栏打开 ${file.path}`}
      onClick={() => onOpenFile?.(file.path)}
    >
      {line}
    </button>
  ) : (
    line
  )

  if (!hasDiff) return opener

  return (
    <TraceCollapsible>
      <div className="flex w-fit max-w-full min-w-0 items-center">
        {opener}
        <TraceCollapsibleTrigger aria-label={`展开 ${file.path} 的差异`} />
      </div>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockContent className="max-h-72">
            {diff.map((item, index) => (
              <CodeBlockLine
                key={index}
                variant={
                  item.type === "added"
                    ? "added"
                    : item.type === "removed"
                      ? "removed"
                      : "default"
                }
              >
                {item.text}
              </CodeBlockLine>
            ))}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}
