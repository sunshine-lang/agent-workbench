import { z } from "zod"

// Also used by the browser to validate imported history. No tool execution,
// filesystem modules or service credentials belong in this module.
const diffLineSchema = z.object({
  type: z.enum(["context", "added", "removed", "separator"]),
  text: z.string(),
})

const writeFileInputSchema = z.object({
  path: z
    .string()
    .min(1)
    .describe(
      'Relative path inside workspace/, e.g. "notes/plan.md" or "demo.html"'
    ),
  content: z.string().describe("Full UTF-8 text content to write to the file."),
})

const writeFileOutputSchema = z.union([
  z.object({ error: z.string() }),
  z.object({
    path: z.string(),
    action: z.enum(["created", "updated"]),
    undoId: z.string().optional(),
    lines: z.number(),
    size: z.number(),
    added: z.number().optional(),
    removed: z.number().optional(),
    diff: z.array(diffLineSchema).optional(),
  }),
])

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
    undoId: z.string().optional(),
    lines: z.number(),
    size: z.number(),
    added: z.number(),
    removed: z.number(),
    diff: z.array(diffLineSchema),
  }),
])

const webSearchInput = z.object({
  query: z.string().min(1).describe("Short web search query."),
})

const webSearchOutput = z.union([
  z.object({ error: z.string() }),
  z.object({
    query: z.string(),
    results: z.array(
      z.object({
        title: z.string(),
        url: z.string(),
        content: z.string(),
      })
    ),
  }),
])

export const toolSchemas = {
  list_files: {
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
  },
  read_file: {
    inputSchema: z.object({
      path: z
        .string()
        .min(1)
        .describe(
          'Relative path inside workspace/, e.g. "README.md" or "src/app.ts"'
        ),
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
  },
  write_file: {
    inputSchema: writeFileInputSchema,
    outputSchema: writeFileOutputSchema,
  },
  edit_file: {
    inputSchema: editFileInputSchema,
    outputSchema: editFileOutputSchema,
  },
  delete_file: {
    inputSchema: z.object({
      path: z
        .string()
        .min(1)
        .describe(
          'Relative path inside workspace/ to delete, e.g. "notes/old.md"'
        ),
      reason: z
        .string()
        .optional()
        .describe(
          "Short explanation shown to the user on why this file should be deleted."
        ),
    }),
    outputSchema: z.union([
      z.object({
        approved: z.literal(false),
        reason: z.string(),
      }),
      z.object({
        approved: z.literal(true),
        deleted: z.string(),
        undoId: z.string().optional(),
      }),
      z.object({
        approved: z.literal(true),
        error: z.string(),
      }),
    ]),
  },
  run_command: {
    inputSchema: z.object({
      command: z
        .string()
        .min(1)
        .describe(
          'Shell command to execute with workspace/ as working directory, e.g. "node demo.js"'
        ),
      reason: z
        .string()
        .optional()
        .describe(
          "Short explanation shown to the user on what this command does."
        ),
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
  },
  github_repo: {
    inputSchema: z.object({
      repo: z
        .string()
        .regex(/^[\w.-]+\/[\w.-]+$/, 'Must be in "owner/name" format.')
        .describe(
          'The repository in "owner/name" format, e.g. "vercel/next.js"'
        ),
    }),
    outputSchema: z.union([
      z.object({ error: z.string() }),
      z.object({
        repo: z.string(),
        description: z.string(),
        stars: z.number(),
        forks: z.number(),
        openIssues: z.number(),
        language: z.string(),
        url: z.string(),
      }),
    ]),
  },
  web_search: { inputSchema: webSearchInput, outputSchema: webSearchOutput },
}
