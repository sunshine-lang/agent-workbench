import { type InferUITools, type UIDataTypes, type UIMessage } from "ai"

import { type PermissionMode } from "@/lib/permissions"
import { askUser } from "./ask_user"
import { githubRepo } from "./github_repo"
import { webSearchApprovalTool, webSearchTool } from "./web_search"
import {
  deleteFileTool,
  editFileTool,
  listFiles,
  readFileTool,
  runCommandTool,
  writeFileTool,
} from "./workspace"

const baseTools = {
  list_files: listFiles,
  read_file: readFileTool,
  edit_file: editFileTool,
  write_file: writeFileTool,
  delete_file: deleteFileTool,
  run_command: runCommandTool,
  github_repo: githubRepo,
  ask_user: askUser,
}

const readOnlyTools = {
  list_files: listFiles,
  read_file: readFileTool,
  github_repo: githubRepo,
  ask_user: askUser,
}

export function getTools(
  _modelId: string,
  planMode = false,
  permissionMode: PermissionMode = "assist"
) {
  const activeTools = planMode ? readOnlyTools : baseTools
  const webSearch =
    permissionMode === "ask" ? webSearchApprovalTool : webSearchTool
  return { ...activeTools, web_search: webSearch }
}

export interface ChatUsageMetadata {
  // Older saved conversations contain counts only.
  modelId?: string
  limit?: number
  input: number
  // Part of input. A null receipt clears the previous step's count.
  cachedInput?: number | null
  output: number
  reasoning: number
  total: number
}

export type ChatUIMessage = UIMessage<
  {
    // Keep an outstanding approval tied to the turn that requested it.
    permissionMode?: PermissionMode
    // Change IDs already restored from the file summary in this reply.
    undoneIds?: string[]
    // Milliseconds per reasoning part, keyed by its index in the message.
    reasoningDurations?: Record<number, number>
    // Latest step token usage for the context window meter.
    usage?: ChatUsageMetadata
  },
  UIDataTypes,
  InferUITools<typeof baseTools> & {
    web_search: {
      input: { query: string }
      output:
        | { error: string }
        | {
            query: string
            results: Array<{ title: string; url: string; content: string }>
          }
    }
  }
>

export type ChatMessagePart = ChatUIMessage["parts"][number]

export type TextMessagePart = Extract<ChatMessagePart, { type: "text" }>

export type ReasoningMessagePart = Extract<
  ChatMessagePart,
  { type: "reasoning" }
>

export type SourceUrlPart = Extract<ChatMessagePart, { type: "source-url" }>

export type GithubRepoToolPart = Extract<
  ChatMessagePart,
  { type: "tool-github_repo" }
>

export type AskUserToolPart = Extract<
  ChatMessagePart,
  { type: "tool-ask_user" }
>

export type WebSearchToolPart = Extract<
  ChatMessagePart,
  { type: "tool-web_search" }
>

export type ListFilesToolPart = Extract<
  ChatMessagePart,
  { type: "tool-list_files" }
>

export type ReadFileToolPart = Extract<
  ChatMessagePart,
  { type: "tool-read_file" }
>

export type WriteFileToolPart = Extract<
  ChatMessagePart,
  { type: "tool-write_file" }
>

export type EditFileToolPart = Extract<
  ChatMessagePart,
  { type: "tool-edit_file" }
>

export type DeleteFileToolPart = Extract<
  ChatMessagePart,
  { type: "tool-delete_file" }
>

export type RunCommandToolPart = Extract<
  ChatMessagePart,
  { type: "tool-run_command" }
>
