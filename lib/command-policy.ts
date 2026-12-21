const NETWORK_BINS = new Set([
  "curl",
  "wget",
  "ssh",
  "scp",
  "sftp",
  "nc",
  "ncat",
  "telnet",
  "ping",
  "dig",
  "nslookup",
  "ftp",
  "rsync",
  "npx",
  "bunx",
])
const PRIVILEGE_BINS = new Set([
  "sudo",
  "su",
  "chmod",
  "chown",
  "chgrp",
  "dd",
  "mkfs",
])
const PACKAGE_BINS = new Set(["npm", "pnpm", "yarn", "bun", "pip", "pip3"])
const PACKAGE_NETWORK = new Set([
  "install",
  "i",
  "add",
  "update",
  "upgrade",
  "publish",
  "login",
  "logout",
  "ci",
])
const GIT_NETWORK = new Set(["push", "pull", "fetch", "clone"])

function isOutsidePath(token: string) {
  if (token === "~" || token.startsWith("~/")) return true
  return /^\/[A-Za-z0-9._-]+/.test(token) && !/[<(=]/.test(token)
}

function tokensOf(command: string): string[] {
  return command
    .split(/[\s;&|()<>'"`]+/)
    .map((token) => token.trim())
    .filter(Boolean)
}

function binName(token: string): string {
  const base = token.split(/[/\\]/).pop() ?? token
  return base.toLowerCase()
}

function nextArg(tokens: string[], index: number): string | undefined {
  for (let i = index + 1; i < tokens.length; i++) {
    if (!tokens[i].startsWith("-")) return tokens[i].toLowerCase()
  }
  return undefined
}

function usesNetwork(text: string, tokens: string[]) {
  if (/https?:\/\//i.test(text)) return true
  for (let i = 0; i < tokens.length; i++) {
    const bin = binName(tokens[i])
    if (NETWORK_BINS.has(bin)) return true
    if (bin === "git" && GIT_NETWORK.has(nextArg(tokens, i) ?? "")) return true
    if (PACKAGE_BINS.has(bin) && PACKAGE_NETWORK.has(nextArg(tokens, i) ?? "")) {
      return true
    }
  }
  return false
}

/**
 * Why this command must stop for confirmation.
 * "ask" requires confirmation even for local commands, which can change files.
 * "assist" stops only for risky actions.
 * Null means it can run on its own.
 */
export function commandApprovalReason(
  command: string,
  gate: "ask" | "assist" = "assist"
): string | null {
  const text = command.trim()
  if (!text) return "命令是空的"

  if (/\b(curl|wget)\b[\s\S]*\|\s*(sh|bash|zsh)\b/i.test(text)) {
    return "这条命令会下载并执行脚本"
  }
  if (/(^|[\s"'`=])\.\.($|[\s"'`/\\;&|])/.test(text)) {
    return "这条命令会离开工作区"
  }
  if (/\bcd\s+([~\/]|[A-Za-z]:)/.test(text)) return "这条命令会离开工作区"

  const tokens = tokensOf(text)
  for (let i = 0; i < tokens.length; i++) {
    if (isOutsidePath(tokens[i])) return "这条命令会离开工作区"
    if (PRIVILEGE_BINS.has(binName(tokens[i]))) return "这条命令需要更高权限"
  }

  if (gate === "ask") {
    return usesNetwork(text, tokens)
      ? "这条命令会使用网络"
      : "命令可能改动文件，请确认后执行"
  }

  return null
}
