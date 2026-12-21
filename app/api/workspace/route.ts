import { z } from "zod"

import { MAX_CHANGES, UndoConflict, undoChanges } from "@/lib/workspace-undo"
import {
  deleteWorkspaceFile,
  editWorkspaceFile,
  getWorkspaceTree,
  readWorkspaceFile,
  WORKSPACE_ROOT,
  writeWorkspaceFile,
} from "@/lib/workspace-fs"

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const filePath = searchParams.get("path")

  try {
    if (filePath) {
      const file = await readWorkspaceFile(filePath)
      return Response.json(file)
    }
    const files = await getWorkspaceTree()
    return Response.json({ files })
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to access workspace."
    const status = message.includes("ENOENT") ? 404 : 400
    return Response.json({ error: message }, { status })
  }
}

const undoSchema = z
  .array(
    z.object({
      path: z.string().min(1),
      undoIds: z.array(z.uuid()).min(1).max(MAX_CHANGES),
    })
  )
  .min(1)
  .max(MAX_CHANGES)

export async function PUT(req: Request) {
  let body: {
    path?: unknown
    content?: unknown
    revert?: unknown
    changes?: unknown
  }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  if (body?.revert === true) {
    const changes = undoSchema.safeParse(body.changes)
    if (!changes.success) {
      return Response.json(
        { error: "需要明确要撤销的文件版本。" },
        { status: 400 }
      )
    }
    try {
      return Response.json(await undoChanges(WORKSPACE_ROOT, changes.data))
    } catch (err) {
      if (err instanceof UndoConflict) {
        return Response.json({ error: err.message }, { status: 409 })
      }
      return Response.json(
        { error: "撤销失败，请检查文件和写入权限。" },
        { status: 500 }
      )
    }
  }

  if (typeof body?.path !== "string") {
    return Response.json({ error: "path must be a string." }, { status: 400 })
  }

  if (typeof body.content !== "string") {
    return Response.json(
      { error: "content must be a string." },
      { status: 400 }
    )
  }

  try {
    const result = await writeWorkspaceFile(body.path, body.content)
    return Response.json(result)
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to write file." },
      { status: 400 }
    )
  }
}

export async function PATCH(req: Request) {
  let body: { path?: unknown; edits?: unknown }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  if (typeof body.path !== "string" || !Array.isArray(body.edits)) {
    return Response.json(
      { error: "path must be a string and edits must be an array." },
      { status: 400 }
    )
  }

  const edits = body.edits.filter(
    (item): item is { oldText: string; newText: string } =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as { oldText?: unknown }).oldText === "string" &&
      typeof (item as { newText?: unknown }).newText === "string"
  )

  try {
    const result = await editWorkspaceFile(body.path, edits)
    return Response.json(result)
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to edit file." },
      { status: 400 }
    )
  }
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url)
  const filePath = searchParams.get("path")

  if (!filePath) {
    return Response.json({ error: "Missing path parameter." }, { status: 400 })
  }

  try {
    return Response.json(await deleteWorkspaceFile(filePath))
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to delete file." },
      { status: 400 }
    )
  }
}
