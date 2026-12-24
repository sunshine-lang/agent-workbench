"use client"

import * as React from "react"
import {
  CheckIcon,
  FilePenIcon,
  FilePlusIcon,
  Trash2Icon,
  Undo2Icon,
} from "lucide-react"

import { type FileChange } from "@/lib/file-changes"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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

const ACTION_LABEL = {
  created: "已新建",
  edited: "已编辑",
  deleted: "已删除",
  unchanged: "内容未变",
} as const

export type OnUndone = (
  messageId: string,
  ids: string[],
  removed: string[]
) => void

export function ChangedFiles({
  messageId,
  files,
  onOpenFile,
  onUndone,
}: {
  messageId: string
  files: FileChange[]
  onOpenFile?: (path: string) => void
  onUndone?: OnUndone
}) {
  const [confirm, setConfirm] = React.useState<FileChange[]>([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")
  const active = files.filter(
    (file) => !file.undone && file.action !== "unchanged"
  )
  const canUndoAll =
    active.length > 1 && active.every((file) => file.undoIds.length)
  const disabled = busy || !onUndone

  async function undo(selected: FileChange[]) {
    if (!onUndone || busy) return
    setConfirm([])
    setBusy(true)
    setError("")
    try {
      const changes = selected.map(({ path, undoIds }) => ({ path, undoIds }))
      const response = await fetch("/api/workspace", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revert: true, changes }),
      })
      const result = await response.json()
      if (!response.ok || !result.reverted) {
        setError(result.error ?? "未能撤销，请检查工作区。")
        return
      }
      onUndone(
        messageId,
        selected.flatMap((file) => file.undoIds),
        selected
          .filter((file) => file.action === "created")
          .map((file) => file.path)
      )
    } catch {
      setError("没有收到撤销结果，请刷新工作区后核对文件。")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Trace className="gap-2.5" aria-busy={busy}>
      {files.length > 1 && (
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">
            改了 {files.length} 个文件
          </span>
          {canUndoAll && (
            <Button
              variant="outline"
              size="xs"
              disabled={disabled}
              onClick={() => setConfirm(active)}
            >
              <Undo2Icon />
              全部撤销
            </Button>
          )}
        </div>
      )}
      {files.map((file) => (
        <FileChangeRow
          key={file.path}
          file={file}
          onOpenFile={onOpenFile}
          disabled={disabled}
          onUndo={() =>
            file.action === "created" ? setConfirm([file]) : void undo([file])
          }
        />
      ))}
      {error && (
        <p role="alert" className="text-sm wrap-anywhere text-destructive">
          {error}
        </p>
      )}

      <Dialog
        open={confirm.length > 0}
        onOpenChange={(open) => {
          if (!open) setConfirm([])
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>撤销这次改动？</DialogTitle>
            <DialogDescription>
              如果文件后来被改过，本次撤销会停止，保留现有内容。
            </DialogDescription>
          </DialogHeader>
          <ul className="max-h-60 space-y-3 overflow-y-auto">
            {confirm.map((file) => (
              <li key={file.path} className="grid gap-1">
                <span className="font-mono text-sm wrap-anywhere">
                  {file.path}
                </span>
                {file.action === "created" ? (
                  <span className="text-destructive">删除本轮新建的文件</span>
                ) : (
                  <span className="text-muted-foreground">
                    {file.action === "deleted"
                      ? "恢复已删除的文件"
                      : "还原到本轮修改前"}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm([])}>
              取消
            </Button>
            <Button
              variant={
                confirm.some((file) => file.action === "created")
                  ? "destructive"
                  : "default"
              }
              disabled={disabled}
              onClick={() => void undo(confirm)}
            >
              确认撤销
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Trace>
  )
}

function FileChangeRow({
  file,
  onOpenFile,
  onUndo,
  disabled,
}: {
  file: FileChange
  onOpenFile?: (path: string) => void
  onUndo: () => void
  disabled: boolean
}) {
  const first = file.steps[0]
  const hasDiff = file.steps.some((step) => step.diff?.length || step.content)
  const canOpen =
    onOpenFile &&
    file.action !== "unchanged" &&
    (file.undone ? file.action !== "created" : file.action !== "deleted")
  const counts =
    file.steps.length === 1 && Boolean(first.added || first.removed)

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
      <TraceTitle title={file.path} className="wrap-anywhere whitespace-normal">
        {ACTION_LABEL[file.action]} {file.path}
      </TraceTitle>
      {file.steps.length > 1 && (
        <TraceDescription>{file.steps.length} 次</TraceDescription>
      )}
      {counts && (
        <TraceDescription className="font-mono">
          {Boolean(first.added) && (
            <span className="text-emerald-600 dark:text-emerald-400">
              +{first.added}
            </span>
          )}
          {first.added && first.removed ? " " : null}
          {Boolean(first.removed) && (
            <span className="text-red-600 dark:text-red-400">
              −{first.removed}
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

  return (
    <TraceCollapsible>
      <div className="flex min-w-0 items-center gap-1">
        {opener}
        {hasDiff && (
          <TraceCollapsibleTrigger
            aria-label={`展开 ${file.path} 的差异`}
            className="shrink-0 p-1"
          />
        )}
        {file.undone ? (
          <span
            role="status"
            className="ml-1 flex shrink-0 items-center gap-1 text-xs text-muted-foreground"
          >
            <CheckIcon className="size-3" />
            已撤销
          </span>
        ) : (
          file.undoIds.length > 0 && (
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground"
              aria-label={`撤销 ${file.path}`}
              disabled={disabled}
              onClick={onUndo}
            >
              <Undo2Icon />
              撤销
            </Button>
          )
        )}
      </div>
      {hasDiff && (
        <TraceCollapsibleContent>
          <CodeBlock size="sm">
            <CodeBlockContent
              wrap
              className="max-h-72 [&_[data-slot=code-block-line]]:pl-5"
            >
              {file.steps.map((step, index) => (
                <React.Fragment key={index}>
                  {file.steps.length > 1 && (
                    <CodeBlockLine className="text-muted-foreground">
                      第 {index + 1} 次 · {ACTION_LABEL[step.action]}
                    </CodeBlockLine>
                  )}
                  {step.content && (
                    <CodeBlockLine
                      variant="added"
                      className="bg-emerald-600/10 after:text-emerald-600"
                    >
                      {step.content}
                    </CodeBlockLine>
                  )}
                  {step.diff?.map((item, i) => (
                    <CodeBlockLine
                      key={i}
                      className={
                        item.type === "added"
                          ? "bg-emerald-600/10 after:text-emerald-600"
                          : undefined
                      }
                      variant={
                        item.type === "added" || item.type === "removed"
                          ? item.type
                          : "default"
                      }
                    >
                      {item.text}
                    </CodeBlockLine>
                  ))}
                </React.Fragment>
              ))}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      )}
    </TraceCollapsible>
  )
}
