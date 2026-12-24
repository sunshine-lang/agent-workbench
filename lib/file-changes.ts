import type { ChatMessagePart } from "@/tools"
import type { DiffLine } from "@/lib/diff"

type Change = {
  path: string
  action: "created" | "edited" | "deleted"
  undoId?: string
  added?: number
  removed?: number
  diff?: DiffLine[]
  content?: string
}

function changeFromPart(part: ChatMessagePart): Change | null {
  if (
    (part.type === "tool-write_file" || part.type === "tool-edit_file") &&
    part.state === "output-available"
  ) {
    const output = part.output
    if (!output || "error" in output) return null
    return {
      ...output,
      action: output.action === "created" ? "created" : "edited",
      content:
        part.type === "tool-write_file" && output.action === "created"
          ? part.input?.content
          : undefined,
    }
  }
  if (part.type === "tool-delete_file" && part.state === "output-available") {
    const output = part.output
    if (output.approved && "deleted" in output) {
      return { path: output.deleted, action: "deleted", undoId: output.undoId }
    }
  }
  return null
}

export type FileChange = {
  path: string
  action: Change["action"] | "unchanged"
  steps: Change[]
  undoIds: string[]
  undone: boolean
}

// Group only completed file operations. Keep pending approvals, denials and
// failures in the conversation, even if the same path was later modified.
export function collectFileChanges(
  parts: ChatMessagePart[],
  undoneIds?: string[]
) {
  const groups = new Map<string, Change[]>()
  const remaining: ChatMessagePart[] = []
  for (const part of parts) {
    const change = changeFromPart(part)
    if (!change) {
      remaining.push(part)
      continue
    }
    const steps = groups.get(change.path) ?? []
    steps.push(change)
    groups.set(change.path, steps)
  }

  const files: FileChange[] = []
  for (const [path, entries] of groups) {
    // Rewriting identical content yields no revision. It must not remove
    // the undo button for real changes earlier in the same reply.
    const steps = entries.filter(
      (step) =>
        step.action !== "edited" ||
        step.undoId ||
        step.added !== 0 ||
        step.removed !== 0
    )
    if (!steps.length) {
      files.push({
        path,
        steps: entries,
        action: "unchanged",
        undoIds: [],
        undone: false,
      })
      continue
    }
    const created = steps[0].action === "created"
    const deleted = steps.at(-1)?.action === "deleted"
    const action = created
      ? deleted
        ? "unchanged"
        : "created"
      : deleted
        ? "deleted"
        : "edited"
    const ids = steps.flatMap((step) => (step.undoId ? [step.undoId] : []))
    // An old transcript or an unsupported operation must never cause
    // "undo" to silently restore just part of this file's changes.
    const undoIds =
      ids.length === steps.length && action !== "unchanged" ? ids : []
    files.push({
      path,
      steps,
      action,
      undoIds,
      undone:
        undoIds.length > 0 && undoIds.every((id) => undoneIds?.includes(id)),
    })
  }
  return { remaining, files }
}
