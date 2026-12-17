import { exec } from "node:child_process"

import { commandApprovalReason } from "@/lib/command-policy"
import { ensureWorkspace, WORKSPACE_ROOT } from "@/lib/workspace-fs"

const TIMEOUT_MS = 15_000
const MAX_OUTPUT_CHARS = 12_000

function truncate(text: string) {
  if (text.length <= MAX_OUTPUT_CHARS) return text
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n…(输出过长，已截断)`
}

export async function POST(req: Request) {
  let body: { command?: unknown; confirmed?: unknown; mode?: unknown }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const command = typeof body.command === "string" ? body.command.trim() : ""
  if (!command) {
    return Response.json({ error: "Command is required." }, { status: 400 })
  }

  const gate = body.mode === "ask" ? "ask" : "assist"
  const reason =
    body.mode === "full" ? null : commandApprovalReason(command, gate)
  if (reason && body.confirmed !== true) {
    return Response.json({ error: reason }, { status: 403 })
  }

  await ensureWorkspace()

  return new Promise<Response>((resolve) => {
    exec(
      command,
      {
        cwd: WORKSPACE_ROOT,
        timeout: TIMEOUT_MS,
        maxBuffer: 256 * 1024,
      },
      (error, stdout, stderr) => {
        const timedOut = Boolean(error && error.killed)
        const exitCode =
          error && typeof error.code === "number"
            ? error.code
            : error
              ? 1
              : 0

        resolve(
          Response.json({
            exitCode,
            stdout: truncate(stdout ?? ""),
            stderr: truncate(
              stderr || (error && !stdout ? error.message : "")
            ),
            timedOut,
          })
        )
      }
    )
  })
}
