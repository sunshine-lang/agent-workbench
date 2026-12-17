export type WorkspaceCommandResult =
  | {
      approved: true
      exitCode: number
      stdout: string
      stderr: string
      timedOut?: boolean
    }
  | { approved: true; error: string }

export async function runWorkspaceCommand(
  command: string,
  options?: { confirmed?: boolean; mode?: "ask" | "assist" | "full" }
): Promise<WorkspaceCommandResult> {
  try {
    const res = await fetch("/api/workspace/exec", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        command,
        confirmed: options?.confirmed === true,
        mode: options?.mode,
      }),
    })
    const data = await res.json()
    if (!res.ok || data.error) {
      return { approved: true, error: data.error ?? "命令执行失败" }
    }
    return {
      approved: true,
      exitCode: Number(data.exitCode ?? 0),
      stdout: String(data.stdout ?? ""),
      stderr: String(data.stderr ?? ""),
      timedOut: Boolean(data.timedOut),
    }
  } catch {
    return { approved: true, error: "请求失败，未能执行命令。" }
  }
}
