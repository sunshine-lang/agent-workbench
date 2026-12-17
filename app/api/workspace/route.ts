import {
  deleteWorkspaceFile,
  editWorkspaceFile,
  getWorkspaceTree,
  readWorkspaceFile,
  revertWorkspaceFile,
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

export async function PUT(req: Request) {
  let body: { path?: unknown; content?: unknown; revert?: unknown }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  if (typeof body.path !== "string") {
    return Response.json({ error: "path must be a string." }, { status: 400 })
  }

  if (body.revert === true) {
    try {
      const result = await revertWorkspaceFile(body.path)
      return Response.json(result)
    } catch (err) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Failed to revert file." },
        { status: 400 }
      )
    }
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
    await deleteWorkspaceFile(filePath)
    return Response.json({ deleted: filePath })
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Failed to delete file." },
      { status: 400 }
    )
  }
}
