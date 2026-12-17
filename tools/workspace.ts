import { tool } from "ai"
import { z } from "zod"

import {
  editWorkspaceFile,
  flattenTree,
  getWorkspaceTree,
  readWorkspaceFile,
  writeWorkspaceFile,
} from "@/lib/workspace-fs"

export const listFiles = tool({
  description:
    "List files and directories inside the user's local workspace/ folder.",
  inputSchema: z.object({
    dir: z
      .string()
      .optional()
      .describe(
        'Optional relative subdirectory inside workspace/, e.g. "notes". Omit to list the workspace root.'
      ),
  }),
  outputSchema: z.union([
    z.object({ error: z.string() }),
    z.object({
      dir: z.string(),
      entries: z.array(
        z.object({
          path: z.string(),
          type: z.enum(["file", "directory"]),
          size: z.number().optional(),
        })
      ),
    }),
  ]),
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
  inputSchema: z.object({
    path: z
      .string()
      .min(1)
      .describe('Relative path inside workspace/, e.g. "README.md" or "src/app.ts"'),
  }),
  outputSchema: z.union([
    z.object({ error: z.string() }),
    z.object({
      path: z.string(),
      content: z.string(),
      lines: z.number(),
      size: z.number(),
    }),
  ]),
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

const diffLineSchema = z.object({
  type: z.enum(["context", "added", "removed", "separator"]),
  text: z.string(),
})

const writeFileDescription =
  "Create a NEW file or overwrite a small file inside the workspace/ directory. For modifying existing files (especially files over 50 lines), ALWAYS prefer edit_file instead to avoid slow rewrites and output truncation."

const writeFileInputSchema = z.object({
  path: z
    .string()
    .min(1)
    .describe('Relative path inside workspace/, e.g. "notes/plan.md" or "demo.html"'),
  content: z.string().describe("Full UTF-8 text content to write to the file."),
})

const writeFileOutputSchema = z.union([
  z.object({ error: z.string() }),
  z.object({
    path: z.string(),
    action: z.enum(["created", "updated"]),
    lines: z.number(),
    size: z.number(),
    added: z.number().optional(),
    removed: z.number().optional(),
    diff: z.array(diffLineSchema).optional(),
  }),
])

export const writeFileTool = tool({
  description: writeFileDescription,
  inputSchema: writeFileInputSchema,
  outputSchema: writeFileOutputSchema,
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

export const writeFileApprovalTool = tool({
  description: writeFileDescription,
  inputSchema: writeFileInputSchema,
  outputSchema: writeFileOutputSchema,
})

const editFileDescription =
  "Edit an existing file inside workspace/ by replacing one or more exact text snippets. ALWAYS use this instead of write_file when modifying existing files—it is much faster, safer, and never truncates large files."

const editFileInputSchema = z.object({
  path: z
    .string()
    .min(1)
    .describe('Relative path inside workspace/, e.g. "todo.html"'),
  edits: z
    .array(
      z.object({
        oldText: z
          .string()
          .min(1)
          .describe("Exact existing text snippet in the file to replace."),
        newText: z
          .string()
          .describe("Replacement text (can be empty string to delete)."),
      })
    )
    .min(1)
    .describe("One or more search-and-replace edits applied in order."),
})

const editFileOutputSchema = z.union([
  z.object({ error: z.string() }),
  z.object({
    path: z.string(),
    action: z.literal("updated"),
    lines: z.number(),
    size: z.number(),
    added: z.number(),
    removed: z.number(),
    diff: z.array(diffLineSchema),
  }),
])

export const editFileTool = tool({
  description: editFileDescription,
  inputSchema: editFileInputSchema,
  outputSchema: editFileOutputSchema,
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

export const editFileApprovalTool = tool({
  description: editFileDescription,
  inputSchema: editFileInputSchema,
  outputSchema: editFileOutputSchema,
})

// Client-approved tool: has no server-side execute so the UI prompts the user
// to confirm or reject before deleting a file.
export const deleteFileTool = tool({
  description:
    "Delete a file or directory inside the workspace/ folder. Requires explicit user approval in the UI before deletion runs.",
  inputSchema: z.object({
    path: z
      .string()
      .min(1)
      .describe('Relative path inside workspace/ to delete, e.g. "notes/old.md"'),
    reason: z
      .string()
      .optional()
      .describe("Short explanation shown to the user on why this file should be deleted."),
  }),
  outputSchema: z.union([
    z.object({
      approved: z.literal(false),
      reason: z.string(),
    }),
    z.object({
      approved: z.literal(true),
      deleted: z.string(),
    }),
    z.object({
      approved: z.literal(true),
      error: z.string(),
    }),
  ]),
})

// Client-approved tool: has no server-side execute so the UI prompts the user
// to review and approve the exact command before running it in workspace/.
export const runCommandTool = tool({
  description:
    "Run a shell command inside the workspace/ directory (for example node, python3, ls, wc, etc.). Requires explicit user approval in the UI before executing.",
  inputSchema: z.object({
    command: z
      .string()
      .min(1)
      .describe('Shell command to execute with workspace/ as working directory, e.g. "node demo.js"'),
    reason: z
      .string()
      .optional()
      .describe("Short explanation shown to the user on what this command does."),
  }),
  outputSchema: z.union([
    z.object({
      approved: z.literal(false),
      reason: z.string(),
    }),
    z.object({
      approved: z.literal(true),
      exitCode: z.number(),
      stdout: z.string(),
      stderr: z.string(),
      timedOut: z.boolean().optional(),
    }),
    z.object({
      approved: z.literal(true),
      error: z.string(),
    }),
  ]),
})
