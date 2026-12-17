"use client"

import {
  BanIcon,
  ExternalLinkIcon,
  FileCode2Icon,
  FileDiffIcon,
  FilePlus2Icon,
  FolderOpenIcon,
  TerminalIcon,
  Trash2Icon,
} from "lucide-react"

import { type DiffLine } from "@/lib/diff"
import {
  type DeleteFileToolPart,
  type EditFileToolPart,
  type ListFilesToolPart,
  type ReadFileToolPart,
  type RunCommandToolPart,
  type WriteFileToolPart,
} from "@/tools"
import { StatusIcon } from "@/components/status-icon"
import { Button } from "@/components/ui/button"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@/components/ui/code-block"
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"

export function ListFilesPart({
  part,
  isStreaming,
  onOpenFile,
}: {
  part: ListFilesToolPart
  isStreaming: boolean
  onOpenFile?: (path: string) => void
}) {
  const dir = part.input?.dir?.trim() || "workspace/"

  if (part.state !== "output-available" && part.state !== "output-error") {
    return (
      <TraceLine status={isStreaming ? "running" : "error"}>
        <TraceIcon>
          <StatusIcon status={isStreaming ? "running" : "error"} />
        </TraceIcon>
        <TraceTitle>
          {isStreaming ? "正在列出目录" : "列出目录失败"} {dir}
        </TraceTitle>
      </TraceLine>
    )
  }

  const output =
    part.state === "output-available" ? part.output : { error: part.errorText }

  if ("error" in output) {
    return (
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <StatusIcon status="error" />
            </TraceIcon>
            <TraceTitle>列出目录失败 {dir}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm" variant="destructive">
            <CodeBlockContent wrap className="max-h-48">
              {output.error}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <FolderOpenIcon className="size-3.5" />
          </TraceIcon>
          <TraceTitle>列出工作区文件</TraceTitle>
          <TraceDescription>{output.entries.length} 项</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockContent wrap className="max-h-56">
            {output.entries.length === 0 ? (
              <span className="text-muted-foreground">（目录为空）</span>
            ) : (
              <div className="flex flex-col gap-1 font-mono text-xs">
                {output.entries.map((entry) =>
                  entry.type === "file" && onOpenFile ? (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => onOpenFile(entry.path)}
                      className="hover:text-foreground text-muted-foreground flex items-center gap-1.5 text-left underline-offset-2 hover:underline"
                    >
                      <span>{entry.path}</span>
                    </button>
                  ) : (
                    <span
                      key={entry.path}
                      className="text-muted-foreground"
                    >
                      {entry.path}
                      {entry.type === "directory" ? "/" : ""}
                    </span>
                  )
                )}
              </div>
            )}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

export function ReadFilePart({
  part,
  isStreaming,
  onOpenFile,
}: {
  part: ReadFileToolPart
  isStreaming: boolean
  onOpenFile?: (path: string) => void
}) {
  const filePath = part.input?.path ?? "file"

  if (part.state !== "output-available" && part.state !== "output-error") {
    return (
      <TraceLine status={isStreaming ? "running" : "error"}>
        <TraceIcon>
          <StatusIcon status={isStreaming ? "running" : "error"} />
        </TraceIcon>
        <TraceTitle>
          {isStreaming ? "正在读取" : "读取失败"} {filePath}
        </TraceTitle>
      </TraceLine>
    )
  }

  const output =
    part.state === "output-available" ? part.output : { error: part.errorText }

  if ("error" in output) {
    return (
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <StatusIcon status="error" />
            </TraceIcon>
            <TraceTitle>读取失败 {filePath}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm" variant="destructive">
            <CodeBlockContent wrap className="max-h-48">
              {output.error}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <FileCode2Icon className="size-3.5" />
          </TraceIcon>
          <TraceTitle>读取 {output.path}</TraceTitle>
          <TraceDescription>{output.lines} 行</TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>{output.path}</CodeBlockTitle>
            <CodeBlockActions>
              {onOpenFile && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="在右侧面板打开"
                  onClick={() => onOpenFile(output.path)}
                >
                  <ExternalLinkIcon />
                </Button>
              )}
              <CodeBlockCopyButton value={output.content} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent wrap className="max-h-64">
            {output.content}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

function DiffLinesView({ lines }: { lines: DiffLine[] }) {
  return (
    <>
      {lines.map((line, index) =>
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
    </>
  )
}

export function WriteFilePart({
  part,
  isStreaming,
  onOpenFile,
}: {
  part: WriteFileToolPart
  isStreaming: boolean
  onOpenFile?: (path: string) => void
}) {
  const filePath = part.input?.path ?? "file"
  const writtenContent = part.input?.content ?? ""

  if (part.state !== "output-available" && part.state !== "output-error") {
    return (
      <TraceLine status={isStreaming ? "running" : "error"}>
        <TraceIcon>
          <StatusIcon status={isStreaming ? "running" : "error"} />
        </TraceIcon>
        <TraceTitle>
          {isStreaming ? "正在写入" : "写入中断"} {filePath}
        </TraceTitle>
        {!isStreaming && (
          <TraceDescription>输出被截断，可让 AI 重试局部编辑</TraceDescription>
        )}
      </TraceLine>
    )
  }

  const output =
    part.state === "output-available" ? part.output : { error: part.errorText }

  if ("error" in output) {
    return (
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <StatusIcon status="error" />
            </TraceIcon>
            <TraceTitle>写入失败 {filePath}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm" variant="destructive">
            <CodeBlockContent wrap className="max-h-48">
              {output.error}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }

  const verb = output.action === "created" ? "新建" : "更新"
  const hasDiff =
    output.action === "updated" &&
    Array.isArray(output.diff) &&
    output.diff.length > 0

  return (
    <TraceCollapsible defaultOpen={hasDiff}>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <FilePlus2Icon className="size-3.5" />
          </TraceIcon>
          <TraceTitle>
            {verb} {output.path}
          </TraceTitle>
          <TraceDescription>
            {output.action === "updated" &&
            typeof output.added === "number" &&
            typeof output.removed === "number" ? (
              <span className="inline-flex items-center gap-1.5 font-mono">
                <span className="text-emerald-600 dark:text-emerald-400">
                  +{output.added}
                </span>
                <span className="text-red-600 dark:text-red-400">
                  -{output.removed}
                </span>
              </span>
            ) : (
              `${output.lines} 行`
            )}
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>{output.path}</CodeBlockTitle>
            <CodeBlockActions>
              {onOpenFile && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onOpenFile(output.path)}
                >
                  <ExternalLinkIcon data-icon="inline-start" />
                  在右侧查看
                </Button>
              )}
              <CodeBlockCopyButton value={writtenContent} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent wrap className="max-h-72">
            {hasDiff ? (
              <DiffLinesView lines={output.diff!} />
            ) : (
              writtenContent
            )}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

export function EditFilePart({
  part,
  isStreaming,
  onOpenFile,
}: {
  part: EditFileToolPart
  isStreaming: boolean
  onOpenFile?: (path: string) => void
}) {
  const filePath = part.input?.path ?? "file"

  if (part.state !== "output-available" && part.state !== "output-error") {
    return (
      <TraceLine status={isStreaming ? "running" : "error"}>
        <TraceIcon>
          <StatusIcon status={isStreaming ? "running" : "error"} />
        </TraceIcon>
        <TraceTitle>
          {isStreaming ? "正在编辑" : "编辑中断"} {filePath}
        </TraceTitle>
      </TraceLine>
    )
  }

  const output =
    part.state === "output-available" ? part.output : { error: part.errorText }

  if ("error" in output) {
    return (
      <TraceCollapsible defaultOpen>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <StatusIcon status="error" />
            </TraceIcon>
            <TraceTitle>编辑失败 {filePath}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm" variant="destructive">
            <CodeBlockContent wrap className="max-h-48">
              {output.error}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }

  return (
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine>
          <TraceIcon>
            <FileDiffIcon className="size-3.5" />
          </TraceIcon>
          <TraceTitle>编辑 {output.path}</TraceTitle>
          <TraceDescription>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span className="text-emerald-600 dark:text-emerald-400">
                +{output.added}
              </span>
              <span className="text-red-600 dark:text-red-400">
                -{output.removed}
              </span>
            </span>
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm">
          <CodeBlockHeader>
            <CodeBlockTitle>{output.path}</CodeBlockTitle>
            <CodeBlockActions>
              {onOpenFile && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => onOpenFile(output.path)}
                >
                  <ExternalLinkIcon data-icon="inline-start" />
                  在右侧查看
                </Button>
              )}
            </CodeBlockActions>
          </CodeBlockHeader>
          <CodeBlockContent wrap className="max-h-72">
            {output.diff.length > 0 ? (
              <DiffLinesView lines={output.diff} />
            ) : (
              <span className="text-muted-foreground">（内容无变化）</span>
            )}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

export function DeleteFilePart({ part }: { part: DeleteFileToolPart }) {
  if (part.state !== "output-available") {
    return null
  }

  const filePath = part.input?.path ?? "file"
  const output = part.output

  if (!output.approved) {
    return (
      <TraceLine status="error">
        <TraceIcon>
          <BanIcon className="size-3.5" />
        </TraceIcon>
        <TraceTitle>已拒绝删除 {filePath}</TraceTitle>
      </TraceLine>
    )
  }

  if ("error" in output) {
    return (
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <StatusIcon status="error" />
            </TraceIcon>
            <TraceTitle>删除失败 {filePath}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm" variant="destructive">
            <CodeBlockContent wrap className="max-h-48">
              {output.error}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }

  return (
    <TraceLine>
      <TraceIcon>
        <Trash2Icon className="size-3.5" />
      </TraceIcon>
      <TraceTitle>已删除 {output.deleted}</TraceTitle>
    </TraceLine>
  )
}

export function RunCommandPart({ part }: { part: RunCommandToolPart }) {
  if (part.state !== "output-available") {
    return null
  }

  const command = part.input?.command ?? "command"
  const output = part.output

  if (!output.approved) {
    return (
      <TraceLine status="error">
        <TraceIcon>
          <BanIcon className="size-3.5" />
        </TraceIcon>
        <TraceTitle>已拒绝执行 {command}</TraceTitle>
      </TraceLine>
    )
  }

  if ("error" in output) {
    return (
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine status="error">
            <TraceIcon>
              <StatusIcon status="error" />
            </TraceIcon>
            <TraceTitle>命令执行失败 {command}</TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <CodeBlock size="sm" variant="destructive">
            <CodeBlockContent wrap className="max-h-64">
              {output.error}
            </CodeBlockContent>
          </CodeBlock>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    )
  }

  const failed = output.exitCode !== 0 || output.timedOut
  const combinedOutput = [output.stdout, output.stderr]
    .filter(Boolean)
    .join(output.stdout && output.stderr ? "\n--- stderr ---\n" : "")

  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine status={failed ? "error" : undefined}>
          <TraceIcon>
            <TerminalIcon className="size-3.5" />
          </TraceIcon>
          <TraceTitle>执行 {command}</TraceTitle>
          <TraceDescription>
            {output.timedOut
              ? "超时"
              : output.exitCode === 0
                ? "成功"
                : `退出码 ${output.exitCode}`}
          </TraceDescription>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <CodeBlock size="sm" variant={failed ? "destructive" : "default"}>
          <CodeBlockHeader>
            <CodeBlockTitle>workspace$ {command}</CodeBlockTitle>
            {combinedOutput && (
              <CodeBlockActions>
                <CodeBlockCopyButton value={combinedOutput} />
              </CodeBlockActions>
            )}
          </CodeBlockHeader>
          <CodeBlockContent wrap className="max-h-64">
            {combinedOutput || "（无输出）"}
          </CodeBlockContent>
        </CodeBlock>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  )
}
