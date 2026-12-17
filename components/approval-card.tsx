"use client"

import * as React from "react"
import {
  CheckIcon,
  FileDiffIcon,
  FilePlus2Icon,
  LoaderCircleIcon,
  SearchIcon,
  ShieldAlertIcon,
  TerminalIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import { commandApprovalReason } from "@/lib/command-policy"
import { runWorkspaceCommand } from "@/lib/workspace-command"
import {
  type DeleteFileToolPart,
  type EditFileToolPart,
  type RunCommandToolPart,
  type WebSearchToolPart,
  type WriteFileToolPart,
} from "@/tools"
import { Button } from "@/components/ui/button"

export type PendingApprovalPart =
  | DeleteFileToolPart
  | RunCommandToolPart
  | WriteFileToolPart
  | EditFileToolPart
  | WebSearchToolPart

export function ApprovalCard({
  part,
  onResolveDelete,
  onResolveCommand,
  onResolveWrite,
  onResolveEdit,
  onResolveSearch,
  onWorkspaceMutated,
}: {
  part: PendingApprovalPart
  onResolveDelete: (
    toolCallId: string,
    output:
      | { approved: false; reason: string }
      | { approved: true; deleted: string }
      | { approved: true; error: string }
  ) => void
  onResolveCommand: (
    toolCallId: string,
    output:
      | { approved: false; reason: string }
      | {
          approved: true
          exitCode: number
          stdout: string
          stderr: string
          timedOut?: boolean
        }
      | { approved: true; error: string }
  ) => void
  onResolveWrite?: (
    toolCallId: string,
    output: NonNullable<WriteFileToolPart["output"]>
  ) => void
  onResolveEdit?: (
    toolCallId: string,
    output: NonNullable<EditFileToolPart["output"]>
  ) => void
  onResolveSearch: (
    toolCallId: string,
    output: NonNullable<WebSearchToolPart["output"]>
  ) => void
  onWorkspaceMutated?: (writtenPath?: string) => void
}) {
  const [running, setRunning] = React.useState(false)
  const ready = part.state === "input-available"

  async function handleApprove() {
    if (!ready || running) return
    setRunning(true)
    try {
      if (part.type === "tool-delete_file") {
        const target = part.input.path
        const res = await fetch(
          `/api/workspace?path=${encodeURIComponent(target)}`,
          { method: "DELETE" }
        )
        const data = await res.json()
        if (!res.ok || data.error) {
          onResolveDelete(part.toolCallId, {
            approved: true,
            error: data.error ?? "删除失败",
          })
        } else {
          onWorkspaceMutated?.()
          onResolveDelete(part.toolCallId, {
            approved: true,
            deleted: target,
          })
        }
      } else if (part.type === "tool-run_command") {
        const output = await runWorkspaceCommand(part.input.command, {
          confirmed: true,
        })
        onWorkspaceMutated?.()
        onResolveCommand(part.toolCallId, output)
      } else if (part.type === "tool-write_file") {
        const res = await fetch("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: part.input.path,
            content: part.input.content,
          }),
        })
        const data = await res.json()
        if (!res.ok || data.error) {
          onResolveWrite?.(part.toolCallId, {
            error: data.error ?? "写入失败",
          })
        } else {
          onWorkspaceMutated?.(data.path)
          onResolveWrite?.(part.toolCallId, data)
        }
      } else if (part.type === "tool-web_search") {
        const res = await fetch("/api/web-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: part.input.query }),
        })
        const data = await res.json()
        if (!res.ok || data.error) {
          onResolveSearch(part.toolCallId, {
            error: data.error ?? "搜索失败",
          })
        } else {
          onResolveSearch(part.toolCallId, data)
        }
      } else if (part.type === "tool-edit_file") {
        const res = await fetch("/api/workspace", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: part.input.path,
            edits: part.input.edits,
          }),
        })
        const data = await res.json()
        if (!res.ok || data.error) {
          onResolveEdit?.(part.toolCallId, {
            error: data.error ?? "编辑失败",
          })
        } else {
          onWorkspaceMutated?.(data.path)
          onResolveEdit?.(part.toolCallId, data)
        }
      }
    } catch {
      if (part.type === "tool-delete_file") {
        onResolveDelete(part.toolCallId, {
          approved: true,
          error: "请求失败，未能完成删除。",
        })
      } else if (part.type === "tool-run_command") {
        onResolveCommand(part.toolCallId, {
          approved: true,
          error: "请求失败，未能执行命令。",
        })
      } else if (part.type === "tool-write_file") {
        onResolveWrite?.(part.toolCallId, { error: "请求失败，未能写入文件。" })
      } else if (part.type === "tool-web_search") {
        onResolveSearch(part.toolCallId, { error: "请求失败，未能完成搜索。" })
      } else {
        onResolveEdit?.(part.toolCallId, { error: "请求失败，未能编辑文件。" })
      }
    } finally {
      setRunning(false)
    }
  }

  function handleReject() {
    if (!ready || running) return
    if (part.type === "tool-delete_file") {
      onResolveDelete(part.toolCallId, {
        approved: false,
        reason: "用户拒绝了该操作。",
      })
    } else if (part.type === "tool-run_command") {
      onResolveCommand(part.toolCallId, {
        approved: false,
        reason: "用户拒绝了该操作。",
      })
    } else if (part.type === "tool-write_file") {
      onResolveWrite?.(part.toolCallId, { error: "用户拒绝了本次写入操作。" })
    } else if (part.type === "tool-web_search") {
      onResolveSearch(part.toolCallId, { error: "用户拒绝了这次联网搜索。" })
    } else {
      onResolveEdit?.(part.toolCallId, { error: "用户拒绝了本次编辑操作。" })
    }
  }

  const isDelete = part.type === "tool-delete_file"
  const isCommand = part.type === "tool-run_command"
  const isWrite = part.type === "tool-write_file"
  const isSearch = part.type === "tool-web_search"

  const title = isDelete
    ? "确认删除工作区文件"
    : isCommand
      ? "确认在工作区执行命令"
      : isSearch
        ? "确认联网搜索"
        : isWrite
          ? "确认写入工作区文件"
          : "确认局部编辑工作区文件"

  const approveLabel = isDelete
    ? "确认删除"
    : isCommand
      ? "允许执行"
      : isSearch
        ? "允许搜索"
        : "允许写入"

  return (
    <div className="sticky bottom-2 isolate z-50 mx-auto w-full max-w-2xl px-6 pt-2">
      <div className="bg-popover text-popover-foreground ring-foreground/10 w-full rounded-3xl p-4 text-sm shadow-lg ring-1">
        {!ready ? (
          <div className="shimmer text-muted-foreground flex items-center gap-2 py-2">
            <ShieldAlertIcon className="size-4" />
            正在准备操作确认…
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={
                  isDelete
                    ? "bg-destructive/10 text-destructive mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full"
                    : "bg-primary/10 text-primary mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full"
                }
              >
                {isDelete ? (
                  <Trash2Icon className="size-4" />
                ) : isCommand ? (
                  <TerminalIcon className="size-4" />
                ) : isSearch ? (
                  <SearchIcon className="size-4" />
                ) : isWrite ? (
                  <FilePlus2Icon className="size-4" />
                ) : (
                  <FileDiffIcon className="size-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{title}</div>
                {"reason" in part.input && part.input.reason && (
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {part.input.reason}
                  </p>
                )}
              </div>
            </div>

            <div className="bg-muted max-h-36 overflow-auto rounded-xl px-3 py-2 font-mono text-xs break-all">
              {isCommand ? (
                <div>
                  <span className="text-muted-foreground select-none">
                    workspace${" "}
                  </span>
                  <span>{part.input.command}</span>
                </div>
              ) : isSearch ? (
                <span>{part.input.query}</span>
              ) : isDelete ? (
                <span>workspace/{part.input.path}</span>
              ) : isWrite ? (
                <span>
                  workspace/{part.input.path}（
                  {part.input.content.split("\n").length} 行）
                </span>
              ) : (
                <span>
                  workspace/{part.input.path}（{part.input.edits.length}{" "}
                  处局部替换）
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground text-xs">
                {isDelete
                  ? "删除后无法自动恢复"
                  : isSearch
                    ? "当前是请求批准，使用互联网前需要确认"
                    : isCommand
                      ? (commandApprovalReason(part.input.command, "ask") ??
                        "将在 workspace/ 目录下运行（超时 15 秒）")
                      : "确认后才会改工作区里的文件"}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={running}
                  onClick={handleReject}
                >
                  <XIcon data-icon="inline-start" />
                  拒绝
                </Button>
                <Button
                  type="button"
                  variant={isDelete ? "destructive" : "default"}
                  size="sm"
                  disabled={running}
                  onClick={handleApprove}
                >
                  {running ? (
                    <LoaderCircleIcon
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  ) : (
                    <CheckIcon data-icon="inline-start" />
                  )}
                  {running ? "执行中…" : approveLabel}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
