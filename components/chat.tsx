"use client"

import * as React from "react"
import { useChat } from "@ai-sdk/react"
import { lastAssistantMessageIsCompleteWithToolCalls } from "ai"

import { commandApprovalReason } from "@/lib/command-policy"
import {
  getContextWindow,
  loadContextBudget,
  loadThinkingMode,
  saveContextBudget,
  saveThinkingMode,
  type ContextBudget,
  type GatewayModel,
  type ThinkingMode,
} from "@/lib/models"
import { type PermissionMode } from "@/lib/permissions"
import { runWorkspaceCommand } from "@/lib/workspace-command"
import { formatChatErrorMessage } from "@/lib/chat-errors"
import { type ChatUIMessage } from "@/tools"
import {
  ApprovalCard,
  type PendingApprovalPart,
} from "@/components/approval-card"
import { ChatMessage } from "@/components/chat-message"
import { PromptForm } from "@/components/prompt-form"
import { QuestionCard } from "@/components/question-card"
import { StatusIcon } from "@/components/status-icon"
import { Suggestions } from "@/components/suggestions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Message, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { Trace, TraceIcon, TraceLine, TraceTitle } from "@/components/ui/trace"

function shouldConfirmTool(
  part: PendingApprovalPart,
  mode: PermissionMode
) {
  if (mode === "full") return false
  if (part.state !== "input-available") return false
  if (part.type === "tool-web_search") return mode === "ask"
  if (part.type !== "tool-run_command") return false
  return commandApprovalReason(part.input.command, mode) !== null
}

export function Chat({
  models,
  id,
  initialMessages,
  onMessagesChange,
  onBusyChange,
  onOpenFile,
  onWorkspaceChange,
  workspaceFiles = [],
  attachedFiles = [],
  onAttachedFilesChange,
  permissionMode = "assist",
  onPermissionModeChange,
  planMode = false,
  onPlanModeChange,
}: {
  models: GatewayModel[]
  id?: string
  initialMessages?: ChatUIMessage[]
  onMessagesChange?: (messages: ChatUIMessage[]) => void
  onBusyChange?: (busy: boolean) => void
  onOpenFile?: (path: string) => void
  onWorkspaceChange?: (writtenPath?: string) => void
  workspaceFiles?: string[]
  attachedFiles?: string[]
  onAttachedFilesChange?: (files: string[]) => void
  permissionMode?: PermissionMode
  onPermissionModeChange?: (mode: PermissionMode) => void
  planMode?: boolean
  onPlanModeChange?: (plan: boolean) => void
}) {
  const [model, setModel] = React.useState(models[0]?.id ?? "")
  const [thinkingMode, setThinkingMode] = React.useState<ThinkingMode>("medium")
  const [contextBudget, setContextBudget] = React.useState<ContextBudget>(300_000)
  const [autoCommand, setAutoCommand] = React.useState<string | null>(null)
  const autoRunIds = React.useRef(new Set<string>())
  const [composerSeed, setComposerSeed] = React.useState<{
    key: number
    text: string
  } | null>(null)
  const editingMessageId = React.useRef<string | null>(null)

  const {
    messages,
    sendMessage,
    regenerate,
    status,
    stop,
    error,
    addToolOutput,
  } = useChat<ChatUIMessage>({
    id,
    messages: initialMessages,
    // Resume the conversation automatically once the user has answered the
    // ask_user questionnaire.
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  })

  const seenWritesRef = React.useRef<Set<string> | null>(null)
  if (seenWritesRef.current === null) {
    const initial = new Set<string>()
    for (const message of initialMessages ?? []) {
      if (message.role !== "assistant") continue
      for (const part of message.parts) {
        if (
          (part.type === "tool-write_file" || part.type === "tool-edit_file") &&
          part.state === "output-available"
        ) {
          initial.add(part.toolCallId)
        }
      }
    }
    seenWritesRef.current = initial
  }

  // Detect newly completed write_file/edit_file tool calls and notify the workspace panel.
  React.useEffect(() => {
    const seen = seenWritesRef.current!
    let latestWrittenPath: string | undefined
    for (const message of messages) {
      if (message.role !== "assistant") continue
      for (const part of message.parts) {
        if (
          (part.type === "tool-write_file" || part.type === "tool-edit_file") &&
          part.state === "output-available" &&
          !("error" in part.output) &&
          !seen.has(part.toolCallId)
        ) {
          seen.add(part.toolCallId)
          latestWrittenPath = part.output.path
        }
      }
    }
    if (latestWrittenPath) {
      onWorkspaceChange?.(latestWrittenPath)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages])

  // Only save once a reply has finished, not on every streamed token.
  React.useEffect(() => {
    if (status === "ready" || status === "error") onMessagesChange?.(messages)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, messages.length])

  const resolvedModel = models.some((m) => m.id === model)
    ? model
    : (models[0]?.id ?? "")

  React.useEffect(() => {
    setThinkingMode(loadThinkingMode(resolvedModel))
    setContextBudget(loadContextBudget(resolvedModel))
  }, [resolvedModel])

  function handleThinkingModeChange(mode: ThinkingMode) {
    setThinkingMode(mode)
    saveThinkingMode(resolvedModel, mode)
  }

  function handleContextBudgetChange(budget: ContextBudget) {
    setContextBudget(budget)
    saveContextBudget(resolvedModel, budget)
  }

  const latestUsage = React.useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const usage = messages[i]?.metadata?.usage
      if (usage) return usage
    }
    return undefined
  }, [messages])

  const modelLimit = getContextWindow(resolvedModel, models)

  const requestBody = {
    model: resolvedModel,
    permissionMode,
    ...(planMode ? { planMode: true } : {}),
    thinkingMode,
    contextBudget,
  }

  const isBusy = status === "submitted" || status === "streaming"

  React.useEffect(() => {
    onBusyChange?.(isBusy)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBusy])

  const lastMessage = messages.at(-1)
  const pendingQuestion =
    lastMessage?.role === "assistant"
      ? lastMessage.parts.find(
          (part): part is Extract<typeof part, { type: "tool-ask_user" }> =>
            part.type === "tool-ask_user" &&
            (part.state === "input-streaming" ||
              part.state === "input-available")
        )
      : undefined

  const pendingTool =
    lastMessage?.role === "assistant"
      ? lastMessage.parts.find(
          (part): part is PendingApprovalPart =>
            (part.type === "tool-delete_file" ||
              part.type === "tool-run_command" ||
              part.type === "tool-write_file" ||
              part.type === "tool-edit_file" ||
              part.type === "tool-web_search") &&
            (part.state === "input-streaming" ||
              part.state === "input-available")
        )
      : undefined

  const commandGate = permissionMode === "ask" ? "ask" : "assist"
  const autoCommandPart =
    pendingTool?.type === "tool-run_command" &&
    pendingTool.state === "input-available" &&
    (permissionMode === "full" ||
      !commandApprovalReason(pendingTool.input.command, commandGate))
      ? pendingTool
      : undefined

  const pendingApproval = pendingTool
    ? shouldConfirmTool(pendingTool, permissionMode)
      ? pendingTool
      : undefined
    : undefined

  React.useEffect(() => {
    if (!autoCommandPart) return
    const toolCallId = autoCommandPart.toolCallId
    if (autoRunIds.current.has(toolCallId)) return
    autoRunIds.current.add(toolCallId)
    const command = autoCommandPart.input.command
    setAutoCommand(command)
    void runWorkspaceCommand(command, { mode: permissionMode }).then((output) => {
      setAutoCommand((current) => (current === command ? null : current))
      onWorkspaceChange?.()
      addToolOutput({
        tool: "run_command",
        toolCallId,
        output,
        options: { body: requestBody },
      })
    })
    // The command id is the trigger. requestBody is read from this render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCommandPart?.toolCallId])

  return (
    <div className="mx-auto flex min-h-0 w-full flex-1 flex-col">
      {messages.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>What can I help with?</EmptyTitle>
              <EmptyDescription>
                Pick a model and start chatting. Responses stream through
                SiliconFlow.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Suggestions
                onSelect={(prompt) =>
                  sendMessage({ text: prompt }, { body: requestBody })
                }
              />
            </EmptyContent>
          </Empty>
        </div>
      ) : (
        <MessageScrollerProvider>
          <MessageScroller className="flex-1">
            <MessageScrollerViewport>
              <MessageScrollerContent className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-6">
                {messages.map((message) => (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    scrollAnchor={message.role === "user"}
                  >
                    <ChatMessage
                      message={message}
                      isStreaming={isBusy && message.id === lastMessage?.id}
                      onOpenFile={onOpenFile}
                      canEdit={!isBusy && Boolean(resolvedModel)}
                      onEdit={(messageId, text) => {
                        editingMessageId.current = messageId
                        setComposerSeed({ key: Date.now(), text })
                      }}
                      onRetry={
                        !isBusy && message.id === lastMessage?.id
                          ? () =>
                              regenerate({
                                messageId: message.id,
                                body: requestBody,
                              })
                          : undefined
                      }
                    />
                  </MessageScrollerItem>
                ))}
                {status === "submitted" && (
                  <MessageScrollerItem messageId="thinking">
                    <Message>
                      <MessageContent>
                        <Trace>
                          <TraceLine status="running">
                            <TraceIcon>
                              <StatusIcon status="running" />
                            </TraceIcon>
                            <TraceTitle>Thinking</TraceTitle>
                          </TraceLine>
                        </Trace>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                )}
              </MessageScrollerContent>
              {pendingQuestion && (
                <QuestionCard
                  part={pendingQuestion}
                  onAnswer={(toolCallId, answer) =>
                    addToolOutput({
                      tool: "ask_user",
                      toolCallId,
                      output: answer,
                      options: { body: requestBody },
                    })
                  }
                />
              )}
              {!pendingQuestion && pendingApproval && (
                <ApprovalCard
                  part={pendingApproval}
                  onWorkspaceMutated={(writtenPath) =>
                    onWorkspaceChange?.(writtenPath)
                  }
                  onResolveDelete={(toolCallId, output) =>
                    addToolOutput({
                      tool: "delete_file",
                      toolCallId,
                      output,
                      options: { body: requestBody },
                    })
                  }
                  onResolveCommand={(toolCallId, output) =>
                    addToolOutput({
                      tool: "run_command",
                      toolCallId,
                      output,
                      options: { body: requestBody },
                    })
                  }
                  onResolveWrite={(toolCallId, output) =>
                    addToolOutput({
                      tool: "write_file",
                      toolCallId,
                      output,
                      options: { body: requestBody },
                    })
                  }
                  onResolveEdit={(toolCallId, output) =>
                    addToolOutput({
                      tool: "edit_file",
                      toolCallId,
                      output,
                      options: { body: requestBody },
                    })
                  }
                  onResolveSearch={(toolCallId, output) =>
                    addToolOutput({
                      tool: "web_search",
                      toolCallId,
                      output,
                      options: { body: requestBody },
                    })
                  }
                />
              )}
            </MessageScrollerViewport>
            <MessageScrollerButton />
          </MessageScroller>
        </MessageScrollerProvider>
      )}

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-6 pb-6">
        {autoCommand && (
          <p className="text-muted-foreground px-1 text-xs">
            正在运行：
            {autoCommand.length > 96
              ? `${autoCommand.slice(0, 96)}…`
              : autoCommand}
          </p>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertTitle>请求失败</AlertTitle>
            <AlertDescription>{formatChatErrorMessage(error)}</AlertDescription>
          </Alert>
        )}
        <PromptForm
          models={models}
          model={resolvedModel}
          onModelChange={setModel}
          thinkingMode={thinkingMode}
          onThinkingModeChange={handleThinkingModeChange}
          contextBudget={contextBudget}
          onContextBudgetChange={handleContextBudgetChange}
          permissionMode={permissionMode}
          onPermissionModeChange={onPermissionModeChange}
          planMode={planMode}
          onPlanModeChange={onPlanModeChange}
          isBusy={isBusy}
          workspaceFiles={workspaceFiles}
          attachedFiles={attachedFiles}
          onAttachedFilesChange={onAttachedFilesChange}
          contextUsage={latestUsage}
          contextLimit={contextBudget}
          contextModelLimit={modelLimit}
          seed={composerSeed}
          onSubmit={(text, files, localAttachments) => {
            if (!resolvedModel) return
            const editingId = editingMessageId.current
            editingMessageId.current = null
            const imageFiles = localAttachments
              .filter((att) => att.kind === "image")
              .map((att) => ({
                type: "file" as const,
                mediaType: att.mediaType,
                filename: att.name,
                url: att.data,
              }))
            const uploadedTextFiles = localAttachments
              .filter((att) => att.kind === "text")
              .map((att) => ({ name: att.name, content: att.data }))

            const badges = [
              ...files.map((f) => `@${f}`),
              ...uploadedTextFiles.map((f) => `[附件: ${f.name}]`),
            ]
            const bodyText = text || "请查看附带的文件或图片。"
            const payloadText =
              badges.length > 0 ? `${badges.join(" ")}\n\n${bodyText}` : bodyText

            const editedFiles =
              editingId && imageFiles.length === 0
                ? (messages
                    .find((item) => item.id === editingId)
                    ?.parts.filter((part) => part.type === "file") ?? [])
                : imageFiles

            sendMessage(
              {
                text: payloadText,
                ...(editedFiles.length > 0 ? { files: editedFiles } : {}),
                ...(editingId ? { messageId: editingId } : {}),
              },
              {
                body: {
                  ...requestBody,
                  ...(files.length > 0 ? { contextFiles: files } : {}),
                  ...(uploadedTextFiles.length > 0
                    ? { uploadedFiles: uploadedTextFiles }
                    : {}),
                },
              }
            )
          }}
          onStop={() => stop()}
        />
      </div>
    </div>
  )
}
