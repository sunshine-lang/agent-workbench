export const PERMISSION_MODES = [
  {
    value: "ask",
    label: "请求批准",
    description: "编辑外部文件和使用互联网时始终询问",
  },
  {
    value: "assist",
    label: "帮我批准",
    description: "仅对检测到的风险操作请求批准",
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
    return "\n\nASK MODE: File reads, edits, and deletes inside workspace/ run immediately. web_search and any command that uses the network or touches anything outside workspace/ wait for approval. If the user rejects an action, do not retry it."
  }
  if (mode === "full") {
    return "\n\nFULL ACCESS: Do not wait for approval, including network commands. File tools still cannot touch paths outside workspace/."
  }
  return "\n\nASSIST MODE: Run workspace edits and ordinary commands without asking, including routine network commands. Wait only when a command looks risky: leaving workspace/, raising privileges, or downloading a script and executing it. If the user rejects an action, do not retry it."
}

export const PLAN_MODE_NOTE =
  "\n\nPLAN MODE IS ACTIVE: You may list and read workspace files, search the web, and ask the user questions. Do not write, edit, delete files, or run commands. Inspect relevant files if needed and present a clear step-by-step plan."
