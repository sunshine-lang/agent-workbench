export const PERMISSION_MODES = [
  {
    value: "ask",
    label: "请求批准",
    description: "读取文件直接进行，新建、覆盖、编辑、删除、执行命令和网页搜索前先询问",
  },
  {
    value: "assist",
    label: "帮我批准",
    description: "文件工具直接执行，检测到高风险命令时询问",
  },
  {
    value: "full",
    label: "完全访问权限",
    description: "可不受限制地访问互联网。文件工具仍只在工作区内",
  },
] as const

export type PermissionMode = (typeof PERMISSION_MODES)[number]["value"]

export function isPermissionMode(value: unknown): value is PermissionMode {
  return value === "ask" || value === "assist" || value === "full"
}

/** Map older saved values onto the Codex-style modes. */
export function normalizePermissionMode(value: unknown): PermissionMode {
  if (value === "ask" || value === "strict") return "ask"
  if (value === "full") return "full"
  return "assist"
}

export function permissionSystemNote(mode: PermissionMode): string {
  if (mode === "ask") {
    return "\n\nASK MODE: Read and list workspace files directly. Use write_file, edit_file or delete_file for changes. These actions, all shell commands and web searches require user approval. Wait for the tool result before claiming success. If the user rejects an action, do not retry it or use another tool to perform it."
  }
  if (mode === "full") {
    return "\n\nFULL ACCESS: Do not wait for approval, including network commands. File tools still cannot touch paths outside workspace/."
  }
  return "\n\nASSIST MODE: Run workspace edits and ordinary commands without asking, including routine network commands. Wait only when a command looks risky: leaving workspace/, raising privileges, or downloading a script and executing it. If the user rejects an action, do not retry it."
}

export const PLAN_MODE_NOTE =
  "\n\nPLAN MODE IS ACTIVE: You may list and read workspace files, search the web, and ask the user questions. Do not write, edit, delete files, or run commands. Inspect relevant files if needed and present a clear step-by-step plan."
