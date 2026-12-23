"use client"

import * as React from "react"
import { useChat } from "@ai-sdk/react"
import {
  lastAssistantMessageIsCompleteWithApprovalResponses,
  lastAssistantMessageIsCompleteWithToolCalls,
} from "ai"

import { commandApprovalReason } from "@/lib/command-policy"
import { modelKey } from "@/lib/provider-types"
import {
  loadContextBudget,
  loadThinkingMode,
  saveContextBudget,
  saveThinkingMode,
  type ContextBudget,
  type ThinkingMode,
} from "@/lib/models"
import { type PermissionMode } from "@/lib/permissions"
import { type SessionDraft } from "@/lib/session-draft"
import { runWorkspaceCommand } from "@/lib/workspace-command"
import { formatChatErrorMessage } from "@/lib/chat-errors"
import { type ChatUIMessage } from "@/tools"
import {
  ApprovalCard,
  type PendingApprovalPart,
} from "@/components/approval-card"
import { ChatMessage } from "@/components/chat-message"
import { type ModelPickerProps } from "@/components/model-select"
import { PromptForm } from "@/components/prompt-form"
import { QuestionCard } from "@/components/question-card"
import { StatusIcon } from "@/components/status-icon"
import { Suggestions } from "@/components/suggestions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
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

const HISTORY_PAGE_SIZE = 30

function modelPreferences(model: string, contextWindow?: number) {
  return {
    model,
    contextWindow,
    thinkingMode: loadThinkingMode(model),
    contextBudget: loadContextBudget(model, contextWindow),
  }
}

export function Chat({
  modelPicker,
  onOpenModelSettings,
  id,
  initialMessages,
  onMessagesChange,
  onBusyChange,
  onOpenFile,
  onWorkspaceChange,
  workspaceFiles = [],
  draft,
  active,
  permissionMode = "assist",
  onPermissionModeChange,
  planMode = false,
  onPlanModeChange,
}: {
  modelPicker: Omit<ModelPickerProps, "current"> & { value?: string }
  onOpenModelSettings: () => void
  id: string
  initialMessages: ChatUIMessage[]
  onMessagesChange: (id: string, messages: ChatUIMessage[]) => void
  onBusyChange: (id: string, busy: boolean) => void
  onOpenFile?: (path: string) => void
  onWorkspaceChange?: (removedPaths?: string[]) => void
  workspaceFiles?: string[]
  draft: SessionDraft
  active: boolean
  permissionMode?: PermissionMode
  onPermissionModeChange?: (mode: PermissionMode) => void
  planMode?: boolean
  onPlanModeChange?: (plan: boolean) => void
}) {
  // Only legacy sessions can fall back to the first model. When the saved
  // selection was removed, require a new choice before sending anything.
  const { models, value } = modelPicker
  const selectedModel = value ? models.find((m) => modelKey(m) === value) : models[0]
  const resolvedModel = selectedModel ? modelKey(selectedModel) : ""
  const contextWindow = selectedModel?.contextWindow
  const [preferences, setPreferences] = React.useState(() =>
    modelPreferences(resolvedModel, contextWindow)
  )
  if (
    preferences.model !== resolvedModel ||
    preferences.contextWindow !== contextWindow
  ) {
    setPreferences(modelPreferences(resolvedModel, contextWindow))
  }
  const { thinkingMode, contextBudget } = preferences
  const [autoCommand, setAutoCommand] = React.useState<string | null>(null)
  const autoRunIds = React.useRef(new Set<string>())

  const {
    messages,
    setMessages,
    sendMessage,
    regenerate,
    status,
    stop,
    error,
    addToolOutput,
    addToolApprovalResponse,
  } = useChat<ChatUIMessage>({
    id,
    messages: initialMessages,
    throttle: 50,
    sendAutomaticallyWhen: (state) =>
      lastAssistantMessageIsCompleteWithApprovalResponses(state) ||
      lastAssistantMessageIsCompleteWithToolCalls(state),
  })

  const lastMessage = messages.at(-1)

  // Page only the view. Keep the SDK's full history for sending and editing.
  const [firstVisible, setFirstVisible] = React.useState(() =>
    Math.max(0, initialMessages.length - HISTORY_PAGE_SIZE)
  )

  function showEarlier() {
    setFirstVisible(Math.max(0, firstVisible - HISTORY_PAGE_SIZE))
  }

  const seenWrites = React.useRef(new Set<string>())

  // The SDK appends tool results to the current assistant turn only.
  React.useEffect(() => {
    if (lastMessage?.role !== "assistant") return
    let changed = false
    const removed = new Set<string>()
    for (const part of lastMessage.parts) {
      if (
        (part.type !== "tool-write_file" &&
          part.type !== "tool-edit_file" &&
          part.type !== "tool-delete_file") ||
        part.state !== "output-available" ||
        "error" in part.output ||
        seenWrites.current.has(part.toolCallId)
      ) continue

      seenWrites.current.add(part.toolCallId)
      changed = true
      if ("path" in part.output) removed.delete(part.output.path)
      if ("deleted" in part.output) removed.add(part.output.deleted)
    }
    if (changed && lastMessage !== initialMessages.at(-1)) {
      onWorkspaceChange?.([...removed])
    }
  }, [lastMessage, initialMessages, onWorkspaceChange])

  const handleUndone = React.useCallback(
    (messageId: string, ids: string[], removed: string[]) => {
      setMessages((current) =>
        current.map((message) => {
          if (message.id !== messageId) return message
          return {
            ...message,
            metadata: {
              ...message.metadata,
              undoneIds: [...(message.metadata?.undoneIds ?? []), ...ids],
            },
          }
        })
      )
      onWorkspaceChange?.(removed)
    },
    [setMessages, onWorkspaceChange]
  )

  // Save the user turn and the final answer, never a partial stream or a
  // freshly opened conversation whose messages have not changed.
  React.useEffect(() => {
    if (status !== "streaming" && messages !== initialMessages) {
      onMessagesChange(id, messages)
    }
  }, [id, initialMessages, messages, onMessagesChange, status])

  function handleThinkingModeChange(mode: ThinkingMode) {
    setPreferences((prev) => ({ ...prev, thinkingMode: mode }))
    saveThinkingMode(resolvedModel, mode)
  }

  function handleContextBudgetChange(budget: ContextBudget) {
    setPreferences((prev) => ({ ...prev, contextBudget: budget }))
    saveContextBudget(resolvedModel, budget)
  }

  // Never silently reuse a prior reply when the newest one lacks usage.
  const latestReply = messages.findLast((message) => message.role === "assistant")
  const usage = latestReply?.metadata?.usage
  // Once a model has been selected, don't attribute untagged legacy usage to it.
  const contextUsage = usage?.modelId || !modelPicker.value ? usage : undefined

  const requestBody = {
    model: selectedModel?.id,
    provider: selectedModel?.provider ?? "siliconflow",
    customWindow: selectedModel?.customWindow,
    permissionMode,
    ...(planMode ? { planMode: true } : {}),
    thinkingMode,
    contextBudget,
  }

  const isBusy = status === "submitted" || status === "streaming"

  // Changing another session's settings must not approve this turn's tools.
  const turnMode =
    lastMessage?.metadata?.permissionMode === "ask" ? "ask" : permissionMode
  const continuation = { ...requestBody, permissionMode: turnMode }

  const pendingQuestion =
    lastMessage?.role === "assistant"
      ? lastMessage.parts.find(
          (part): part is Extract<typeof part, { type: "tool-ask_user" }> =>
            part.type === "tool-ask_user" &&
            ((isBusy && part.state === "input-streaming") ||
              part.state === "input-available")
        )
      : undefined

  const pendingTool =
    lastMessage?.role === "assistant"
      ? lastMessage.parts.find(
          (part): part is PendingApprovalPart =>
            ((part.type === "tool-write_file" ||
              part.type === "tool-edit_file" ||
              part.type === "tool-delete_file") &&
              part.state === "approval-requested" &&
              !part.approval.isAutomatic) ||
            ((part.type === "tool-run_command" ||
              (part.type === "tool-web_search" && turnMode === "ask")) &&
              part.state === "input-available")
        )
      : undefined

  const autoCommandPart =
    pendingTool?.type === "tool-run_command" &&
    (turnMode === "full" ||
      !commandApprovalReason(pendingTool.input.command, turnMode))
      ? pendingTool
      : undefined

  const pendingApproval = autoCommandPart ? undefined : pendingTool
  const waiting = Boolean(pendingApproval || pendingQuestion)

  const working = isBusy || Boolean(autoCommandPart) || autoCommand !== null
  React.useEffect(() => {
    onBusyChange(id, working)
  }, [id, working, onBusyChange])

  React.useEffect(() => {
    if (!autoCommandPart) return
    const toolCallId = autoCommandPart.toolCallId
    if (autoRunIds.current.has(toolCallId)) return
    autoRunIds.current.add(toolCallId)
    const command = autoCommandPart.input.command
    setAutoCommand(command)
    void runWorkspaceCommand(command, { mode: turnMode }).then((output) => {
      setAutoCommand((current) => (current === command ? null : current))
      onWorkspaceChange?.()
      addToolOutput({
        tool: "run_command",
        toolCallId,
        output,
        options: { body: continuation },
      })
    })
    // The command id is the trigger. Use this render’s settings when continuing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCommandPart?.toolCallId])

  const handleEdit = React.useCallback(
    (messageId: string, text: string) =>
      draft.update({ input: text, editingMessageId: messageId }),
    [draft]
  )

  // Keep the SDK subscription alive while rendering only the open conversation.
  if (!active) return null

  return (
    <div className="mx-auto flex min-h-0 w-full flex-1 flex-col">
      {messages.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>今天想做什么？</EmptyTitle>
              <EmptyDescription>
                {!selectedModel
                  ? "在设置的「模型与 API」中添加或选择一个模型。"
                  : selectedModel.configured === false
                    ? `请先配置 ${selectedModel.providerName}，或切换到已配置的模型。`
                    : "输入你的需求，或从下面的示例开始。"}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Suggestions
                onSelect={(prompt) => {
                  if (!resolvedModel || selectedModel?.configured === false)
                    return onOpenModelSettings()
                  sendMessage({ text: prompt }, { body: requestBody })
                }}
              />
            </EmptyContent>
          </Empty>
        </div>
      ) : (
        <MessageScrollerProvider autoScroll>
          <MessageScroller className="flex-1">
            <MessageScrollerViewport
              preserveScrollOnPrepend
              onScroll={(event) => {
                if (firstVisible > 0 && event.currentTarget.scrollTop <= 8) {
                  showEarlier()
                }
              }}
            >
              {firstVisible > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mx-auto mt-3 flex text-muted-foreground"
                  onClick={showEarlier}
                >
                  查看更早的消息（还有 {firstVisible} 条）
                </Button>
              )}
              <MessageScrollerContent className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-6 py-6">
                {messages.slice(firstVisible).map((message) => (
                  <MessageScrollerItem key={message.id} messageId={message.id}>
                    <ChatMessage
                      message={message}
                      isStreaming={isBusy && message.id === lastMessage?.id}
                      onOpenFile={onOpenFile}
                      onUndone={working || waiting ? undefined : handleUndone}
                      canEdit={
                        message.role === "user" &&
                        !isBusy &&
                        !waiting &&
                        Boolean(resolvedModel)
                      }
                      onEdit={handleEdit}
                      onRetry={
                        resolvedModel &&
                        selectedModel?.configured !== false &&
                        !isBusy &&
                        !waiting &&
                        message.id === lastMessage?.id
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
                      options: { body: continuation },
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
        {!isBusy && !pendingQuestion && pendingApproval && (
          <ApprovalCard
            key={pendingApproval.toolCallId}
            part={pendingApproval}
            onFileDecision={(id, approved) =>
              addToolApprovalResponse({
                id,
                approved,
                reason: approved ? undefined : "用户已拒绝，请勿重试此操作。",
                options: { body: continuation },
              })
            }
            onWorkspaceMutated={() => onWorkspaceChange?.()}
            onResolveCommand={(toolCallId, output) =>
              addToolOutput({
                tool: "run_command",
                toolCallId,
                output,
                options: { body: continuation },
              })
            }
            onResolveSearch={(toolCallId, output) =>
              addToolOutput({
                tool: "web_search",
                toolCallId,
                output,
                options: { body: continuation },
              })
            }
          />
        )}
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
          modelPicker={{
            models,
            current: selectedModel,
            onValueChange: modelPicker.onValueChange,
          }}
          thinkingMode={thinkingMode}
          onThinkingModeChange={handleThinkingModeChange}
          contextBudget={contextBudget}
          onContextBudgetChange={handleContextBudgetChange}
          permissionMode={permissionMode}
          onPermissionModeChange={onPermissionModeChange}
          planMode={planMode}
          onPlanModeChange={onPlanModeChange}
          isBusy={isBusy}
          waitingForDecision={waiting}
          workspaceFiles={workspaceFiles}
          draft={draft}
          contextUsage={contextUsage}
          onSubmit={(text, files, localAttachments, editingId) => {
            if (!resolvedModel) return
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

            const editedIndex = editingId
              ? messages.findIndex((item) => item.id === editingId)
              : -1
            if (editedIndex >= 0) {
              // Returning to an edit draft can truncate history before this page.
              setFirstVisible(
                Math.min(
                  firstVisible,
                  Math.max(0, editedIndex + 1 - HISTORY_PAGE_SIZE)
                )
              )
            }
            const editedFiles =
              editedIndex >= 0 && imageFiles.length === 0
                ? messages[editedIndex].parts.filter(
                    (part) => part.type === "file"
                  )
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
