import { tool } from "ai"
import { toolSchemas } from "./tool-schemas"

import {
  deleteWorkspaceFile,
  editWorkspaceFile,
  flattenTree,
  getWorkspaceTree,
  readWorkspaceFile,
  writeWorkspaceFile,
} from "@/lib/workspace-fs"

export const listFiles = tool({
  description:
    "List files and directories inside the user's local workspace/ folder.",
  ...toolSchemas.list_files,
  execute: async ({ dir }) => {
    try {
      const tree = await getWorkspaceTree(dir ?? "")
      return {
        dir: dir?.trim() || ".",
        entries: flattenTree(tree),
      }
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Failed to list files.",
      }
    }
  },
})

export const readFileTool = tool({
  description:
    "Read the full text content of a file inside the workspace/ directory.",
  ...toolSchemas.read_file,
  execute: async ({ path }) => {
    try {
      const file = await readWorkspaceFile(path)
      return {
        path: file.path,
        content: file.content,
        lines: file.lines,
        size: file.size,
      }
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Failed to read file.",
      }
    }
  },
})

const writeFileDescription =
  "Create a NEW file or overwrite a small file inside the workspace/ directory. For modifying existing files (especially files over 50 lines), ALWAYS prefer edit_file instead to avoid slow rewrites and output truncation."

export const writeFileTool = tool({
  description: writeFileDescription,
  ...toolSchemas.write_file,
  execute: async ({ path, content }) => {
    try {
      return await writeWorkspaceFile(path, content)
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Failed to write file.",
      }
    }
  },
})

const editFileDescription =
  "Edit an existing file inside workspace/ by replacing one or more exact text snippets. ALWAYS use this instead of write_file when modifying existing files—it is much faster, safer, and never truncates large files."

export const editFileTool = tool({
  description: editFileDescription,
  ...toolSchemas.edit_file,
  execute: async ({ path, edits }) => {
    try {
      return await editWorkspaceFile(path, edits)
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Failed to edit file.",
      }
    }
  },
})

export const deleteFileTool = tool({
  description:
    "Delete a file or directory inside the workspace/ folder. In ask mode, wait for user approval. Never use a command to perform a rejected operation.",
  ...toolSchemas.delete_file,
  execute: async ({ path }) => {
    try {
      await deleteWorkspaceFile(path)
      return { approved: true as const, deleted: path }
    } catch (err) {
      return {
        approved: true as const,
        error: err instanceof Error ? err.message : "删除失败",
      }
    }
  },
})

// The client applies the current turn's command policy before running the command.
export const runCommandTool = tool({
  description:
    "Run a shell command with workspace/ as the working directory. In assist mode, ordinary commands run immediately and only risky ones wait. In ask mode, every command waits for approval. Never use commands to bypass a file approval. In full access, commands run without asking.",
  ...toolSchemas.run_command,
})
