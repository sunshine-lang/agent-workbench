import { promises as fs } from "node:fs"
import path from "node:path"

import { compactDiffLines, computeLineDiff, type DiffLine } from "@/lib/diff"

export const WORKSPACE_ROOT = path.resolve(process.cwd(), "workspace")
const MAX_FILE_BYTES = 512 * 1024 // 512 KB
const IGNORED_NAMES = new Set([".DS_Store", "node_modules", ".git"])

interface FileSnapshot {
  previousContent: string
  added: number
  removed: number
}

// Persist pre-edit snapshots on globalThis so they survive Next.js dev HMR.
const globalForSnapshots = globalThis as unknown as {
  __workspaceSnapshotsV2?: Map<string, FileSnapshot>
}
const snapshots =
  globalForSnapshots.__workspaceSnapshotsV2 ??
  (globalForSnapshots.__workspaceSnapshotsV2 = new Map<string, FileSnapshot>())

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

const STARTER_README = `# 欢迎来到你的 AI 工作区

这里是由 AI 助手管理的 \`workspace/\` 目录。

你可以直接在对话中让 AI 帮你：
- 查看工作区里有哪些文件
- 创建笔记、代码或小型 HTML 页面
- 读取并修改已有的文件

所有文件操作都限制在 \`workspace/\` 目录内，不会影响项目其他文件。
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

  if (
    relative.startsWith("..") ||
    path.isAbsolute(relative)
  ) {
    throw new Error(`Invalid path "${relPath}": must stay inside workspace/.`)
  }

  return {
    absPath,
    relPath: relative.split(path.sep).join("/"),
  }
}

async function readTree(
  dirAbs: string,
  dirRel: string,
  depth = 0
): Promise<WorkspaceTreeNode[]> {
  if (depth > 8) return []
  const entries = await fs.readdir(dirAbs, { withFileTypes: true })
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
      const stat = await fs.stat(childAbs)
      const snap = snapshots.get(childRel)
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
  const stat = await fs.stat(absPath)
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
  const stat = await fs.stat(absPath)
  if (!stat.isFile()) {
    throw new Error(`"${normalized}" is not a file.`)
  }
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error(
      `File "${normalized}" is too large (${stat.size} bytes, limit ${MAX_FILE_BYTES}).`
    )
  }
  const content = await fs.readFile(absPath, "utf8")
  const snap = snapshots.get(normalized)
  return {
    path: normalized,
    content,
    size: stat.size,
    lines: content === "" ? 0 : content.split("\n").length,
    updatedAt: stat.mtimeMs,
    previousContent:
      snap !== undefined && snap.previousContent !== content
        ? snap.previousContent
        : null,
  }
}

export async function writeWorkspaceFile(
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

  let existed = false
  let previousContent = ""
  try {
    const stat = await fs.stat(absPath)
    if (stat.isDirectory()) {
      throw new Error(`"${normalized}" is a directory.`)
    }
    existed = true
    previousContent = await fs.readFile(absPath, "utf8")
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err
    }
  }

  await fs.mkdir(path.dirname(absPath), { recursive: true })
  await fs.writeFile(absPath, content, "utf8")

  const lineCount = content === "" ? 0 : content.split("\n").length
  const fullDiff = existed
    ? computeLineDiff(previousContent, content)
    : { lines: [], added: lineCount, removed: 0 }

  if (existed && previousContent !== content) {
    snapshots.set(normalized, {
      previousContent,
      added: fullDiff.added,
      removed: fullDiff.removed,
    })
  }

  return {
    path: normalized,
    size: byteSize,
    lines: lineCount,
    action: existed ? "updated" : "created",
    added: fullDiff.added,
    removed: fullDiff.removed,
    diff: existed ? compactDiffLines(fullDiff.lines, 3, 120) : [],
  }
}

export async function editWorkspaceFile(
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
}> {
  await ensureWorkspace()
  const { absPath, relPath: normalized } = resolveSafePath(relPath)
  if (!normalized) {
    throw new Error("File path is required.")
  }
  if (!edits.length) {
    throw new Error("At least one edit is required.")
  }

  const stat = await fs.stat(absPath)
  if (!stat.isFile()) {
    throw new Error(`"${normalized}" is not a file.`)
  }

  const previousContent = await fs.readFile(absPath, "utf8")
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

  const finalContent = hasCrlf ? nextContent.replace(/\n/g, "\r\n") : nextContent
  const byteSize = Buffer.byteLength(finalContent, "utf8")
  if (byteSize > MAX_FILE_BYTES) {
    throw new Error(
      `Content is too large (${byteSize} bytes, limit ${MAX_FILE_BYTES}).`
    )
  }

  await fs.writeFile(absPath, finalContent, "utf8")

  const lineCount = finalContent === "" ? 0 : finalContent.split("\n").length
  const fullDiff = computeLineDiff(previousContent, finalContent)

  if (previousContent !== finalContent) {
    snapshots.set(normalized, {
      previousContent,
      added: fullDiff.added,
      removed: fullDiff.removed,
    })
  }

  return {
    path: normalized,
    size: byteSize,
    lines: lineCount,
    action: "updated",
    added: fullDiff.added,
    removed: fullDiff.removed,
    diff: compactDiffLines(fullDiff.lines, 3, 120),
  }
}

export async function revertWorkspaceFile(relPath: string): Promise<{
  path: string
  reverted: boolean
}> {
  await ensureWorkspace()
  const { absPath, relPath: normalized } = resolveSafePath(relPath)
  if (!normalized) {
    throw new Error("File path is required.")
  }
  const snap = snapshots.get(normalized)
  if (snap === undefined) {
    throw new Error(`No previous version recorded for "${normalized}".`)
  }
  await fs.writeFile(absPath, snap.previousContent, "utf8")
  snapshots.delete(normalized)
  return { path: normalized, reverted: true }
}

export async function deleteWorkspaceFile(relPath: string): Promise<void> {
  await ensureWorkspace()
  const { absPath, relPath: normalized } = resolveSafePath(relPath)
  if (!normalized) {
    throw new Error("Cannot delete workspace root.")
  }
  await fs.rm(absPath, { recursive: true, force: false })
  snapshots.delete(normalized)
}
