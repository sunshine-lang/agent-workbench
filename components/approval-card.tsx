"use client"

import * as React from "react"
import {
  CheckIcon,
  FileDiffIcon,
  FilePlus2Icon,
  LoaderCircleIcon,
  SearchIcon,
  TerminalIcon,
  Trash2Icon,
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
import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockLine,
} from "@/components/ui/code-block"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"

type FileApproval = Extract<
  DeleteFileToolPart | WriteFileToolPart | EditFileToolPart,
  { state: "approval-requested" }
>

export type PendingApprovalPart =
  | FileApproval
  | Extract<
      RunCommandToolPart | WebSearchToolPart,
      { state: "input-available" }
    >

function FilePreview({ part }: { part: FileApproval }) {
  if (part.type === "tool-delete_file") return null

  return (
    <CodeBlock size="sm">
      <CodeBlockContent wrap className="max-h-40 overscroll-contain">
        {part.type === "tool-write_file"
          ? part.input.content || "（空文件）"
          : part.input.edits.map(({ oldText, newText }, index) => (
              <React.Fragment key={index}>
                <CodeBlockLine variant="removed">
                  <span className="sr-only">修改前</span>
                  {oldText}
                </CodeBlockLine>
                <CodeBlockLine
                  variant="added"
                  className="bg-emerald-600/10 after:text-emerald-700 dark:after:text-emerald-400"
                >
                  <span className="sr-only">修改后</span>
                  {newText || "（移除此段）"}
                </CodeBlockLine>
              </React.Fragment>
            ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

export function ApprovalCard({
  part,
  onFileDecision,
  onResolveCommand,
  onResolveSearch,
  onWorkspaceMutated,
}: {
  part: PendingApprovalPart
  onFileDecision: (id: string, approved: boolean) => void | PromiseLike<void>
  onResolveCommand: (
    toolCallId: string,
    output: NonNullable<RunCommandToolPart["output"]>
  ) => void
  onResolveSearch: (
    toolCallId: string,
    output: NonNullable<WebSearchToolPart["output"]>
  ) => void
  onWorkspaceMutated: () => void
}) {
  const [running, setRunning] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const isDelete = part.type === "tool-delete_file"
  const isCommand = part.type === "tool-run_command"
  const isSearch = part.type === "tool-web_search"
  const isWrite = part.type === "tool-write_file"

  async function decide(approved: boolean) {
    if (running) return
    setFailed(false)
    setRunning(true)
    try {
      if (part.state === "approval-requested") {
        // Only the SDK resumes the server tool. Never apply the file change here.
        await onFileDecision(part.approval.id, approved)
      } else if (part.type === "tool-run_command") {
        if (!approved) {
          onResolveCommand(part.toolCallId, {
            approved: false,
            reason: "用户拒绝了该操作。",
          })
          return
        }
        const output = await runWorkspaceCommand(part.input.command, {
          confirmed: true,
        })
        onWorkspaceMutated()
        onResolveCommand(part.toolCallId, output)
      } else if (!approved) {
        onResolveSearch(part.toolCallId, { error: "用户拒绝了这次联网搜索。" })
      } else {
        const res = await fetch("/api/web-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: part.input.query }),
        })
        const data = await res.json()
        onResolveSearch(
          part.toolCallId,
          res.ok && !data.error ? data : { error: data.error ?? "搜索失败" }
        )
      }
    } catch {
      if (isSearch) {
        onResolveSearch(part.toolCallId, { error: "请求失败，未能完成搜索。" })
      } else {
        setFailed(true)
      }
    } finally {
      setRunning(false)
    }
  }

  const title = isDelete
    ? "确认删除工作区文件或目录"
    : isCommand
      ? "确认在工作区执行命令"
      : isSearch
        ? "确认联网搜索"
        : isWrite
          ? "确认写入工作区文件"
          : "确认修改工作区文件"

  const approveLabel = isDelete
    ? "确认删除"
    : isCommand
      ? "允许执行"
      : isSearch
        ? "允许搜索"
        : isWrite
          ? "允许写入"
          : "允许修改"

  const detail = isCommand
    ? part.input.command
    : isSearch
      ? part.input.query
      : `workspace/${part.input.path}`
  const hint = isDelete
    ? "目录及其中的文件会一起删除。目录和超过 512 KB 的文件删除后无法自动恢复。"
    : isCommand
      ? commandApprovalReason(part.input.command, "ask")
      : isSearch
        ? "确认后将发送以上搜索词。"
        : isWrite
          ? "将写入以下完整内容。如果文件已经存在，将覆盖原文件。"
          : `共 ${part.input.edits.length} 处替换，红色为原文，绿色为新内容。`
  const reason = isDelete || isCommand ? part.input.reason : undefined

  return (
    <Item
      variant="outline"
      size="sm"
      role="group"
      aria-label={title}
      className="max-h-[48dvh] gap-2 overflow-y-auto bg-background shadow-sm"
    >
      <ItemMedia variant="icon">
        {isDelete ? (
          <Trash2Icon className="text-destructive" />
        ) : isCommand ? (
          <TerminalIcon />
        ) : isSearch ? (
          <SearchIcon />
        ) : isWrite ? (
          <FilePlus2Icon />
        ) : (
          <FileDiffIcon />
        )}
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle>{title}</ItemTitle>
        <ItemDescription className="line-clamp-none">
          <code className="block break-all whitespace-pre-wrap text-foreground">
            {detail}
          </code>
          <span className={isDelete ? "text-destructive" : undefined}>
            {hint}
          </span>
          {reason && <span className="block break-words">{reason}</span>}
        </ItemDescription>
      </ItemContent>
      {part.state === "approval-requested" && <FilePreview part={part} />}
      {failed && (
        <p role="alert" className="text-destructive w-full text-sm">
          未能提交决定，请重试。
        </p>
      )}
      <ItemActions className="w-full justify-end">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={running}
          onClick={() => decide(false)}
        >
          拒绝
        </Button>
        <Button
          type="button"
          variant={isDelete ? "destructive" : "default"}
          size="sm"
          disabled={running}
          onClick={() => decide(true)}
        >
          {running ? (
            <LoaderCircleIcon className="animate-spin" />
          ) : (
            <CheckIcon />
          )}
          {running ? "处理中…" : approveLabel}
        </Button>
      </ItemActions>
    </Item>
  )
}
