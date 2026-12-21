"use client"

import * as React from "react"

import {
  type ChatMessagePart,
  type ChatUIMessage,
  type TextMessagePart,
} from "@/tools"
import { ChainOfThought } from "@/components/chain-of-thought"
import { MessageActions } from "@/components/message-actions"
import { AskUserPart } from "@/components/parts/ask-user-part"
import { GithubRepoPart } from "@/components/parts/github-repo-part"
import { ReasoningPart } from "@/components/parts/reasoning-part"
import {
  ChangedFiles,
  FileChangeRow,
  fileChangeFromPart,
  fileChangesFromParts,
} from "@/components/parts/file-change-row"
import { SourcesPart } from "@/components/parts/sources-part"
import { TextPart } from "@/components/parts/text-part"
import { WebSearchPart } from "@/components/parts/web-search-part"
import {
  DeleteFilePart,
  EditFilePart,
  ListFilesPart,
  ReadFilePart,
  RunCommandPart,
  WriteFilePart,
} from "@/components/parts/workspace-tool-part"
import { CheckIcon, CopyIcon, PencilIcon } from "lucide-react"

import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { Message, MessageContent, MessageFooter } from "@/components/ui/message"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Trace } from "@/components/ui/trace"

type StepPart = Extract<
  ChatMessagePart,
  {
    type:
      | "reasoning"
      | "tool-list_files"
      | "tool-read_file"
      | "tool-edit_file"
      | "tool-write_file"
      | "tool-delete_file"
      | "tool-run_command"
      | "tool-github_repo"
      | "tool-ask_user"
      | "tool-web_search"
  }
>

export const ChatMessage = React.memo(function ChatMessage({
  message,
  isStreaming = false,
  onRetry,
  onOpenFile,
  onEdit,
  canEdit = false,
}: {
  message: ChatUIMessage
  isStreaming?: boolean
  onRetry?: () => void
  onOpenFile?: (path: string) => void
  onEdit?: (messageId: string, text: string) => void
  canEdit?: boolean
}) {
  if (message.role === "user") {
    return (
      <UserMessage
        message={message}
        canEdit={canEdit}
        onEdit={onEdit}
      />
    )
  }

  const blocks = groupParts(message.parts)
  const reasoningParts = message.parts.filter(
    (part) => part.type === "reasoning"
  )
  const text = blocks
    .flatMap((block) => (Array.isArray(block) ? [] : block.text))
    .join("\n\n")

  const shownInPlace = new Set<string>()

  function renderStepPart(part: StepPart, partIndex: number, alone: boolean) {
    const change = alone ? fileChangeFromPart(part) : null
    if (change && "toolCallId" in part) {
      shownInPlace.add(part.toolCallId)
      return (
        <FileChangeRow
          key={part.toolCallId}
          file={change}
          onOpenFile={onOpenFile}
        />
      )
    }

    switch (part.type) {
      case "reasoning":
        return (
          <ReasoningPart
            key={partIndex}
            part={part}
            isStreaming={isStreaming}
            duration={
              message.metadata?.reasoningDurations?.[
                reasoningParts.indexOf(part)
              ]
            }
          />
        )
      case "tool-list_files":
        return (
          <ListFilesPart
            key={part.toolCallId}
            part={part}
            isStreaming={isStreaming}
            onOpenFile={onOpenFile}
          />
        )
      case "tool-read_file":
        return (
          <ReadFilePart
            key={part.toolCallId}
            part={part}
            isStreaming={isStreaming}
            onOpenFile={onOpenFile}
          />
        )
      case "tool-edit_file":
        return (
          <EditFilePart
            key={part.toolCallId}
            part={part}
            isStreaming={isStreaming}
          />
        )
      case "tool-write_file":
        return (
          <WriteFilePart
            key={part.toolCallId}
            part={part}
            isStreaming={isStreaming}
          />
        )
      case "tool-delete_file":
        return <DeleteFilePart key={part.toolCallId} part={part} />
      case "tool-run_command":
        return <RunCommandPart key={part.toolCallId} part={part} />
      case "tool-github_repo":
        return (
          <GithubRepoPart
            key={part.toolCallId}
            part={part}
            isStreaming={isStreaming}
          />
        )
      case "tool-ask_user":
        return <AskUserPart key={part.toolCallId} part={part} />
      case "tool-web_search":
        return (
          <WebSearchPart
            key={part.toolCallId}
            part={part}
            isStreaming={isStreaming}
          />
        )
    }
  }

  return (
    <Message align="start">
      <MessageContent>
        {blocks.map((block, index) => {
          if (!Array.isArray(block)) {
            return (
              <TextPart
                key={index}
                part={block}
                streaming={isStreaming && index === blocks.length - 1}
              />
            )
          }

          const hasFollowingBlock = index < blocks.length - 1
          const blockRunning = isStreaming && !hasFollowingBlock
          const failedCount = block.filter((part) => isStepFailed(part)).length
          const totalReasoningMs = block.reduce((sum, part) => {
            if (part.type !== "reasoning") return sum
            const ms =
              message.metadata?.reasoningDurations?.[
                reasoningParts.indexOf(part)
              ] ?? 0
            return sum + ms
          }, 0)

          // Keep outstanding and denied operations visible outside the collapsed summary.
          const showDecisions = block.some(
            (part) =>
              part.state === "approval-requested" ||
              part.state === "approval-responded" ||
              part.state === "output-denied"
          )
          if (block.length >= 2 && !showDecisions) {
            return (
              <ChainOfThought
                key={index}
                stepCount={block.length}
                failedCount={failedCount}
                running={blockRunning}
                totalReasoningMs={totalReasoningMs}
              >
                {block.map((part, partIndex) =>
                  renderStepPart(part, partIndex, false)
                )}
              </ChainOfThought>
            )
          }

          return (
            <Trace key={index}>
              {block.map((part, partIndex) =>
                renderStepPart(part, partIndex, true)
              )}
            </Trace>
          )
        })}
        {!isStreaming && (
          <ChangedFiles
            files={fileChangesFromParts(message.parts).filter((file) => {
              const latest = message.parts.findLast(
                (part) => fileChangeFromPart(part)?.path === file.path
              )
              return !(
                latest &&
                "toolCallId" in latest &&
                shownInPlace.has(latest.toolCallId)
              )
            })}
            onOpenFile={onOpenFile}
          />
        )}
        {!isStreaming && <SourcesPart parts={message.parts} />}
        {!isStreaming && text && (
          <MessageActions text={text} onRetry={onRetry} />
        )}
      </MessageContent>
    </Message>
  )
})

function isStepFailed(part: StepPart): boolean {
  if (part.type === "reasoning") return false
  if (part.state === "output-error") return true
  if (part.state !== "output-available") return false
  if (
    typeof part.output === "object" &&
    part.output !== null &&
    "error" in part.output
  ) {
    return true
  }
  return false
}

// Text splits the steps into runs, and each run of steps gets its own Trace.
function UserMessage({
  message,
  canEdit,
  onEdit,
}: {
  message: ChatUIMessage
  canEdit: boolean
  onEdit?: (messageId: string, text: string) => void
}) {
  const [copied, setCopied] = React.useState(false)
  const fileParts = message.parts.filter((part) => part.type === "file")
  const textContent = message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("")

  React.useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timeout)
  }, [copied])

  return (
    <Message align="end">
      <MessageContent>
        <Bubble align="end" variant="muted">
          <BubbleContent className="flex flex-col gap-2">
            {fileParts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {fileParts.map((part, i) =>
                  part.mediaType?.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={i}
                      src={part.url}
                      alt={part.filename ?? "uploaded image"}
                      className="max-h-48 max-w-64 rounded-xl object-contain"
                    />
                  ) : (
                    <span
                      key={i}
                      className="bg-background/70 rounded-lg px-2 py-1 font-mono text-xs"
                    >
                      {part.filename ?? "附件"}
                    </span>
                  )
                )}
              </div>
            )}
            {textContent && (
              <div className="whitespace-pre-wrap">{textContent}</div>
            )}
          </BubbleContent>
        </Bubble>
        <MessageFooter>
          {textContent && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={copied ? "已复制" : "复制"}
                    onClick={() => {
                      navigator.clipboard
                        .writeText(textContent)
                        .then(() => setCopied(true))
                        .catch(() => {})
                    }}
                  />
                }
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
              </TooltipTrigger>
              <TooltipContent>{copied ? "已复制" : "复制"}</TooltipContent>
            </Tooltip>
          )}
          {canEdit && onEdit && textContent && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="编辑"
                    onClick={() => onEdit(message.id, textContent)}
                  />
                }
              >
                <PencilIcon />
              </TooltipTrigger>
              <TooltipContent>编辑</TooltipContent>
            </Tooltip>
          )}
        </MessageFooter>
      </MessageContent>
    </Message>
  )
}

function groupParts(parts: ChatMessagePart[]) {
  return mergeTextParts(parts).reduce<(TextMessagePart | StepPart[])[]>(
    (blocks, part) => {
      if (part.type === "text") {
        if (part.text.trim()) {
          blocks.push(part)
        }
        return blocks
      }

      if (!isStepPart(part)) {
        return blocks
      }

      const last = blocks.at(-1)
      if (Array.isArray(last)) {
        last.push(part)
      } else {
        blocks.push([part])
      }
      return blocks
    },
    []
  )
}

function isStepPart(part: ChatMessagePart): part is StepPart {
  // Pending client-resolved tools render in QuestionCard or ApprovalCard, not Trace.
  if (
    part.type === "tool-ask_user" ||
    part.type === "tool-run_command" ||
    (part.type === "tool-web_search" && part.state === "input-available")
  ) {
    return part.state === "output-available"
  }

  return (
    part.type === "reasoning" ||
    part.type === "tool-list_files" ||
    part.type === "tool-read_file" ||
    part.type === "tool-edit_file" ||
    part.type === "tool-delete_file" ||
    part.type === "tool-write_file" ||
    part.type === "tool-github_repo" ||
    part.type === "tool-web_search"
  )
}

// Web search replies stream one text part per citation, so join them back
// into one markdown document.
function mergeTextParts(parts: ChatMessagePart[]) {
  return parts
    .filter((part) => part.type !== "source-url")
    .reduce<ChatMessagePart[]>((merged, part) => {
      const last = merged.at(-1)
      if (part.type === "text" && last?.type === "text") {
        merged[merged.length - 1] = { ...part, text: last.text + part.text }
        return merged
      }
      merged.push(part)
      return merged
    }, [])
}
