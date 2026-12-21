"use client"

import {
  ExternalLinkIcon,
  FileCode2Icon,
  FileDiffIcon,
  FilePlus2Icon,
  FolderOpenIcon,
  TerminalIcon,
  Trash2Icon,
} from "lucide-react"

import {
  type DeleteFileToolPart,
  type EditFileToolPart,
  type ListFilesToolPart,
  type ReadFileToolPart,
  type RunCommandToolPart,
  type WriteFileToolPart,
} from "@/tools"
import { Button } from "@/components/ui/button"
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@/components/ui/code-block"
import {
  Tool,
  ToolDescription,
  ToolOutput,
} from "@/components/ui/tool"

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
  const output = part.state === "output-available" ? part.output : null
  const failed =
    part.state === "output-error" ||
    (output !== null && "error" in output)
  const errorText =
    part.state === "output-error"
      ? part.errorText
      : output && "error" in output
        ? output.error
        : ""

  return (
    <Tool
      state={part.state}
      streaming={isStreaming}
      failed={failed}
      icon={<FolderOpenIcon />}
      runningTitle={`正在列出 ${dir}`}
      failedTitle={`列出失败 ${dir}`}
      title={
        output && !("error" in output)
          ? `已列出 ${dir}`
          : `列出 ${dir}`
      }
      description={
        output && !("error" in output) ? (
          <ToolDescription>{output.entries.length} 项</ToolDescription>
        ) : undefined
      }
    >
      {failed ? (
        <ToolOutput failed>{errorText}</ToolOutput>
      ) : output && !("error" in output) ? (
        <ToolOutput>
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
                    className="hover:text-foreground text-left underline-offset-2 hover:underline"
                  >
                    {entry.path}
                  </button>
                ) : (
                  <span key={entry.path}>
                    {entry.path}
                    {entry.type === "directory" ? "/" : ""}
                  </span>
                )
              )}
            </div>
          )}
        </ToolOutput>
      ) : null}
    </Tool>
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
  const filePath = part.input?.path ?? "文件"
  const output = part.state === "output-available" ? part.output : null
  const failed =
    part.state === "output-error" ||
    (output !== null && "error" in output)
  const errorText =
    part.state === "output-error"
      ? part.errorText
      : output && "error" in output
        ? output.error
        : ""

  return (
    <Tool
      state={part.state}
      streaming={isStreaming}
      failed={failed}
      icon={<FileCode2Icon />}
      runningTitle={`正在读取 ${filePath}`}
      failedTitle={`读取失败 ${filePath}`}
      title={
        output && !("error" in output) ? `已读取 ${output.path}` : `读取 ${filePath}`
      }
      description={
        output && !("error" in output) ? (
          <ToolDescription>{output.lines} 行</ToolDescription>
        ) : undefined
      }
    >
      {failed ? (
        <ToolOutput failed>{errorText}</ToolOutput>
      ) : output && !("error" in output) ? (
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
      ) : null}
    </Tool>
  )
}

export function WriteFilePart({
  part,
  isStreaming,
}: {
  part: WriteFileToolPart
  isStreaming: boolean
}) {
  const filePath = part.input?.path ?? "文件"
  const output = part.state === "output-available" ? part.output : null
  const failed =
    part.state === "output-error" ||
    (output !== null && "error" in output)
  const errorText =
    part.state === "output-error"
      ? part.errorText
      : output && "error" in output
        ? output.error
        : ""
  return (
    <Tool
      state={part.state}
      streaming={isStreaming}
      failed={failed}
      icon={<FilePlus2Icon />}
      denied={part.state === "output-denied"}
      deniedTitle={`已拒绝写入 ${filePath}`}
      runningTitle={`正在准备写入 ${filePath}`}
      failedTitle={`写入失败 ${filePath}`}
      title={
        output && !("error" in output)
          ? `${output.action === "created" ? "已新建" : "已更新"} ${output.path}`
          : `写入 ${filePath}`
      }
      description={
        !isStreaming && (part.state === "input-streaming" || part.state === "input-available") ? (
          <ToolDescription>输出被截断，可让 AI 重试局部编辑</ToolDescription>
        ) : output && !("error" in output) ? (
          <ToolDescription>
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
          </ToolDescription>
        ) : undefined
      }
    >
      {failed ? <ToolOutput failed>{errorText}</ToolOutput> : null}
    </Tool>
  )
}

export function EditFilePart({
  part,
  isStreaming,
}: {
  part: EditFileToolPart
  isStreaming: boolean
}) {
  const filePath = part.input?.path ?? "文件"
  const output = part.state === "output-available" ? part.output : null
  const failed =
    part.state === "output-error" ||
    (output !== null && "error" in output)
  const errorText =
    part.state === "output-error"
      ? part.errorText
      : output && "error" in output
        ? output.error
        : ""

  return (
    <Tool
      state={part.state}
      streaming={isStreaming}
      failed={failed}
      icon={<FileDiffIcon />}
      denied={part.state === "output-denied"}
      deniedTitle={`已拒绝修改 ${filePath}`}
      runningTitle={`正在准备修改 ${filePath}`}
      failedTitle={`编辑失败 ${filePath}`}
      title={
        output && !("error" in output) ? `已编辑 ${output.path}` : `编辑 ${filePath}`
      }
      description={
        output && !("error" in output) ? (
          <ToolDescription>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span className="text-emerald-600 dark:text-emerald-400">
                +{output.added}
              </span>
              <span className="text-red-600 dark:text-red-400">
                -{output.removed}
              </span>
            </span>
          </ToolDescription>
        ) : undefined
      }
    >
      {failed ? <ToolOutput failed>{errorText}</ToolOutput> : null}
    </Tool>
  )
}

export function DeleteFilePart({ part }: { part: DeleteFileToolPart }) {
  const filePath = part.input?.path ?? "文件"
  if (part.state !== "output-available") {
    if (part.state === "input-streaming" || part.state === "input-available") return null
    return (
      <Tool
        state={part.state}
        streaming={false}
        denied={part.state === "output-denied"}
        deniedTitle={`已拒绝删除 ${filePath}`}
        failed={part.state === "output-error"}
        failedTitle={`删除失败 ${filePath}`}
        icon={<Trash2Icon />}
        title={`删除 ${filePath}`}
      />
    )
  }
  const output = part.output
  const denied = !output.approved
  const failed = output.approved && "error" in output

  return (
    <Tool
      state={part.state}
      streaming={false}
      denied={denied}
      failed={failed}
      icon={<Trash2Icon />}
      deniedTitle={`已拒绝删除 ${filePath}`}
      failedTitle={`删除失败 ${filePath}`}
      title={output.approved && "deleted" in output ? `已删除 ${output.deleted}` : `删除 ${filePath}`}
    >
      {failed && "error" in output ? <ToolOutput failed>{output.error}</ToolOutput> : null}
    </Tool>
  )
}

export function RunCommandPart({ part }: { part: RunCommandToolPart }) {
  if (part.state !== "output-available") return null

  const command = part.input?.command ?? "命令"
  const output = part.output
  const denied = !output.approved
  const failed =
    output.approved &&
    ("error" in output || output.exitCode !== 0 || Boolean(output.timedOut))
  const combined =
    output.approved && !("error" in output)
      ? [output.stdout, output.stderr]
          .filter(Boolean)
          .join(output.stdout && output.stderr ? "\n--- stderr ---\n" : "")
      : ""

  return (
    <Tool
      state={part.state}
      streaming={false}
      denied={denied}
      failed={failed}
      icon={<TerminalIcon />}
      deniedTitle={`已拒绝 ${command}`}
      failedTitle={`执行失败 ${command}`}
      title={`已执行 ${command}`}
      description={
        output.approved && !("error" in output) ? (
          <ToolDescription>
            {output.timedOut
              ? "超时"
              : output.exitCode === 0
                ? "成功"
                : `退出码 ${output.exitCode}`}
          </ToolDescription>
        ) : undefined
      }
    >
      {output.approved && "error" in output ? (
        <ToolOutput failed>{output.error}</ToolOutput>
      ) : output.approved ? (
        <CodeBlock size="sm" variant={failed ? "destructive" : "default"}>
          <CodeBlockHeader>
            <CodeBlockTitle>workspace$ {command}</CodeBlockTitle>
            {combined && (
              <CodeBlockActions>
                <CodeBlockCopyButton value={combined} />
              </CodeBlockActions>
            )}
          </CodeBlockHeader>
          <CodeBlockContent wrap className="max-h-64">
            {combined || "（无输出）"}
          </CodeBlockContent>
        </CodeBlock>
      ) : null}
    </Tool>
  )
}
