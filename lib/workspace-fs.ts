import { promises as fs } from "node:fs"
import path from "node:path"

import { compactDiffLines, computeLineDiff, type DiffLine } from "@/lib/diff"
import {
  forgetChanges,
  latestChange,
  MAX_FILE_BYTES,
  mutateWorkspace,
  recordChange,
} from "@/lib/workspace-undo"

export const WORKSPACE_ROOT = path.resolve(process.cwd(), "workspace")
const IGNORED_NAMES = new Set([".DS_Store", "node_modules", ".git"])

export interface WorkspaceTreeNode {
  name: string
  path: string
  type: "file" | "directory"
  size?: number
  updatedAt?: number
  hasDiff?: boolean
  diffAdded?: number
  diffRemoved?: number
  children?: WorkspaceTreeNode[]
}

const STARTER_README = `# 工作区

这里是 Agent 的沙箱。对话里的文件工具只能读写这个目录。

在这里产生的笔记、页面和脚本都留在本机，不会进 git。模板仓库只保留这份说明。
`

let initialized = false

export async function ensureWorkspace(): Promise<void> {
  if (initialized) return
  try {
    await fs.access(WORKSPACE_ROOT)
  } catch {
    await fs.mkdir(WORKSPACE_ROOT, { recursive: true })
    await fs.writeFile(
      path.join(WORKSPACE_ROOT, "README.md"),
      STARTER_README,
      "utf8"
    )
  }
  initialized = true
}

export function resolveSafePath(relPath = ""): {
  absPath: string
  relPath: string
} {
  let cleaned = relPath
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^\.\//, "")
  if (cleaned === "workspace") {
    cleaned = ""
  } else if (cleaned.startsWith("workspace/")) {
    cleaned = cleaned.slice("workspace/".length)
  }
  const absPath = path.resolve(WORKSPACE_ROOT, cleaned || ".")
  const relative = path.relative(WORKSPACE_ROOT, absPath)

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Invalid path "${relPath}": must stay inside workspace/.`)
  }

  return {
    absPath,
    relPath: relative.split(path.sep).join("/"),
  }
}

// Files under workspace/ belong to the running app. Tracing these dynamic
// paths at build time would package local files as server dependencies.
function workspaceBytes(file: string) {
  return fs.readFile(/*turbopackIgnore: true*/ file)
}

function workspaceStat(file: string) {
  return fs.stat(/*turbopackIgnore: true*/ file)
}

async function readTree(
  dirAbs: string,
  dirRel: string,
  depth = 0
): Promise<WorkspaceTreeNode[]> {
  if (depth > 8) return []
  const entries = await fs.readdir(/*turbopackIgnore: true*/ dirAbs, {
    withFileTypes: true,
  })
  const nodes: WorkspaceTreeNode[] = []

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name)) continue
    const childRel = dirRel ? `${dirRel}/${entry.name}` : entry.name
    const childAbs = path.join(dirAbs, entry.name)

    if (entry.isDirectory()) {
      const children = await readTree(childAbs, childRel, depth + 1)
      nodes.push({
        name: entry.name,
        path: childRel,
        type: "directory",
        children,
      })
    } else if (entry.isFile()) {
      const stat = await workspaceStat(childAbs)
      const change = latestChange(childRel)
      const snap = change?.before && change.after ? change : undefined
      nodes.push({
        name: entry.name,
        path: childRel,
        type: "file",
        size: stat.size,
        updatedAt: stat.mtimeMs,
        hasDiff: Boolean(snap),
        ...(snap ? { diffAdded: snap.added, diffRemoved: snap.removed } : {}),
      })
    }
  }

  return nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === "directory" ? -1 : 1
    return a.name.localeCompare(b.name)
  })
}

export async function getWorkspaceTree(
  subpath = ""
): Promise<WorkspaceTreeNode[]> {
  await ensureWorkspace()
  const { absPath, relPath } = resolveSafePath(subpath)
  const stat = await workspaceStat(absPath)
  if (!stat.isDirectory()) {
    throw new Error(`"${subpath || "."}" is not a directory.`)
  }
  return readTree(absPath, relPath)
}

export function flattenTree(
  nodes: WorkspaceTreeNode[]
): Array<{ path: string; type: "file" | "directory"; size?: number }> {
  const result: Array<{
    path: string
    type: "file" | "directory"
    size?: number
  }> = []
  for (const node of nodes) {
    result.push({ path: node.path, type: node.type, size: node.size })
    if (node.children) {
      result.push(...flattenTree(node.children))
    }
  }
  return result
}

export async function readWorkspaceFile(relPath: string): Promise<{
  path: string
  content: string
  size: number
  lines: number
  updatedAt: number
  previousContent: string | null
}> {
  await ensureWorkspace()
  const { absPath, relPath: normalized } = resolveSafePath(relPath)
  if (!normalized) {
    throw new Error("File path is required.")
  }
  const stat = await workspaceStat(absPath)
  if (!stat.isFile()) {
    throw new Error(`"${normalized}" is not a file.`)
  }
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error(
      `File "${normalized}" is too large (${stat.size} bytes, limit ${MAX_FILE_BYTES}).`
    )
  }
  const bytes = await workspaceBytes(absPath)
  const content = bytes.toString("utf8")
  const snap = latestChange(normalized)
  return {
    path: normalized,
    content,
    size: stat.size,
    lines: content === "" ? 0 : content.split("\n").length,
    updatedAt: stat.mtimeMs,
    previousContent:
      snap?.after?.equals(bytes) && snap.before !== null
        ? snap.before.toString("utf8")
        : null,
  }
}

export function writeWorkspaceFile(relPath: string, content: string) {
  return mutateWorkspace(() => writeFile(relPath, content))
}

async function writeFile(
  relPath: string,
  content: string
): Promise<{
  path: string
  size: number
  lines: number
  action: "created" | "updated"
  added: number
  removed: number
  diff: DiffLine[]
  undoId?: string
}> {
  await ensureWorkspace()
  const { absPath, relPath: normalized } = resolveSafePath(relPath)
  if (!normalized) {
    throw new Error("File path is required.")
  }
  const byteSize = Buffer.byteLength(content, "utf8")
  if (byteSize > MAX_FILE_BYTES) {
    throw new Error(
      `Content is too large (${byteSize} bytes, limit ${MAX_FILE_BYTES}).`
    )
  }

  let before: Buffer | null = null
  try {
    const stat = await workspaceStat(absPath)
    if (stat.isDirectory()) {
      throw new Error(`"${normalized}" is a directory.`)
    }
    before = await workspaceBytes(absPath)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err
    }
  }

  await fs.mkdir(path.dirname(absPath), { recursive: true })
  await fs.writeFile(absPath, content, "utf8")

  const lineCount = content === "" ? 0 : content.split("\n").length
  const fullDiff = before
    ? computeLineDiff(before.toString("utf8"), content)
    : { lines: [], added: lineCount, removed: 0 }

  const undoId = recordChange(
    normalized,
    before,
    Buffer.from(content),
    fullDiff
  )

  return {
    undoId,
    path: normalized,
    size: byteSize,
    lines: lineCount,
    action: before ? "updated" : "created",
    added: fullDiff.added,
    removed: fullDiff.removed,
    diff: before ? compactDiffLines(fullDiff.lines, 3, 120) : [],
  }
}

export function editWorkspaceFile(
  relPath: string,
  edits: Array<{ oldText: string; newText: string }>
) {
  return mutateWorkspace(() => editFile(relPath, edits))
}

async function editFile(
  relPath: string,
  edits: Array<{ oldText: string; newText: string }>
): Promise<{
  path: string
  size: number
  lines: number
  action: "updated"
  added: number
  removed: number
  diff: DiffLine[]
  undoId?: string
}> {
  await ensureWorkspace()
  const { absPath, relPath: normalized } = resolveSafePath(relPath)
  if (!normalized) {
    throw new Error("File path is required.")
  }
  if (!edits.length) {
    throw new Error("At least one edit is required.")
  }

  const stat = await workspaceStat(absPath)
  if (!stat.isFile()) {
    throw new Error(`"${normalized}" is not a file.`)
  }

  const before = await workspaceBytes(absPath)
  const previousContent = before.toString("utf8")
  const hasCrlf = previousContent.includes("\r\n")
  let nextContent = previousContent.replace(/\r\n/g, "\n")

  for (let i = 0; i < edits.length; i++) {
    const oldNorm = edits[i].oldText.replace(/\r\n/g, "\n")
    const newNorm = edits[i].newText.replace(/\r\n/g, "\n")
    const idx = nextContent.indexOf(oldNorm)
    if (idx === -1) {
      const preview = oldNorm.slice(0, 80).replace(/\n/g, "\\n")
      throw new Error(
        `Edit #${i + 1} failed: could not find matching text "${preview}" in ${normalized}. Please read_file first and pass the exact text.`
      )
    }
    nextContent =
      nextContent.slice(0, idx) +
      newNorm +
      nextContent.slice(idx + oldNorm.length)
  }

  const finalContent = hasCrlf
    ? nextContent.replace(/\n/g, "\r\n")
    : nextContent
  const byteSize = Buffer.byteLength(finalContent, "utf8")
  if (byteSize > MAX_FILE_BYTES) {
    throw new Error(
      `Content is too large (${byteSize} bytes, limit ${MAX_FILE_BYTES}).`
    )
  }

  await fs.writeFile(absPath, finalContent, "utf8")

  const lineCount = finalContent === "" ? 0 : finalContent.split("\n").length
  const fullDiff = computeLineDiff(previousContent, finalContent)

  const undoId = recordChange(
    normalized,
    before,
    Buffer.from(finalContent),
    fullDiff
  )

  return {
    undoId,
    path: normalized,
    size: byteSize,
    lines: lineCount,
    action: "updated",
    added: fullDiff.added,
    removed: fullDiff.removed,
    diff: compactDiffLines(fullDiff.lines, 3, 120),
  }
}

export function deleteWorkspaceFile(relPath: string) {
  return mutateWorkspace(async () => {
    await ensureWorkspace()
    const { absPath, relPath: normalized } = resolveSafePath(relPath)
    if (!normalized) throw new Error("Cannot delete workspace root.")

    const stat = await fs.lstat(/*turbopackIgnore: true*/ absPath)
    const before =
      stat.isFile() && stat.size <= MAX_FILE_BYTES
        ? await workspaceBytes(absPath)
        : null
    await fs.rm(absPath, { recursive: stat.isDirectory(), force: false })
    if (before === null) {
      forgetChanges(normalized)
      return { deleted: normalized }
    }
    return {
      deleted: normalized,
      undoId: recordChange(normalized, before, null),
    }
  })
}
