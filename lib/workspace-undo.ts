import { randomUUID } from "node:crypto"
import { promises as fs } from "node:fs"
import path from "node:path"

export const MAX_FILE_BYTES = 512 * 1024
export const MAX_CHANGES = 64

interface Change {
  id: string
  path: string
  before: Buffer | null
  after: Buffer | null
  added: number
  removed: number
  previous?: string
}

interface Journal {
  entries: Map<string, Change>
  heads: Map<string, string>
  pending: Promise<void>
}

// Shared by the chat and workspace routes. Keep deleted contents out of
// transcripts, backups and the filesystem. Bound memory even on long runs.
const host = globalThis as typeof globalThis & { __workbenchUndo?: Journal }
const journal: Journal = (host.__workbenchUndo ??= {
  entries: new Map(),
  heads: new Map(),
  pending: Promise.resolve(),
})

// File tools can run in parallel, even across chat sessions. The check and
// write of a whole undo must be serialized with all other workbench writes.
export function mutateWorkspace<T>(fn: () => Promise<T>) {
  const result = journal.pending.then(fn)
  journal.pending = result.then(
    () => {},
    () => {}
  )
  return result
}

function key(file: string) {
  return process.platform === "win32" ? file.toLowerCase() : file
}

function same(a: Buffer | null, b: Buffer | null) {
  return a === b || (a !== null && b !== null && a.equals(b))
}

export function latestChange(file: string) {
  const id = journal.heads.get(key(file))
  return id ? journal.entries.get(id) : undefined
}

export function forgetChanges(file: string) {
  const folder = key(file)
  for (const [id, change] of journal.entries) {
    const item = key(change.path)
    if (item === folder || item.startsWith(folder + "/")) {
      journal.entries.delete(id)
      journal.heads.delete(item)
    }
  }
}

export function recordChange(
  file: string,
  before: Buffer | null,
  after: Buffer | null,
  counts = { added: 0, removed: 0 }
) {
  if (same(before, after)) return
  if (
    (before?.length ?? 0) > MAX_FILE_BYTES ||
    (after?.length ?? 0) > MAX_FILE_BYTES
  ) {
    forgetChanges(file)
    return
  }
  const last = latestChange(file)
  const id = randomUUID()
  journal.entries.set(id, {
    id,
    path: file,
    before,
    after,
    added: counts.added,
    removed: counts.removed,
    previous: last && same(last.after, before) ? last.id : undefined,
  })
  journal.heads.set(key(file), id)
  if (journal.entries.size > MAX_CHANGES) {
    const first = journal.entries.values().next().value!
    journal.entries.delete(first.id)
    if (journal.heads.get(key(first.path)) === first.id)
      journal.heads.delete(key(first.path))
  }
  return id
}

export class UndoConflict extends Error {}

export type UndoRequest = { path: string; undoIds: string[] }

// IDs, not the current filename alone, select the exact tool calls. A batch
// can only undo a contiguous suffix of the live history of each file.
function plan({ path: file, undoIds }: UndoRequest) {
  const ids = new Set(undoIds)
  const current = latestChange(file)
  if (
    ids.size !== undoIds.length ||
    !current ||
    undoIds.some((id) => journal.entries.get(id)?.path !== file)
  ) {
    throw new UndoConflict(`「${file}」的撤销记录已失效或已撤销。`)
  }

  let oldest = current
  for (;;) {
    if (!ids.delete(oldest.id)) {
      throw new UndoConflict(`「${file}」还有其他修改，请先处理较新的版本。`)
    }
    if (!ids.size) break
    const previous = oldest.previous && journal.entries.get(oldest.previous)
    if (!previous)
      throw new UndoConflict(
        `「${file}」在两次操作之间被改过，已保留当前内容。`
      )
    oldest = previous
  }
  return {
    file: current.path,
    before: oldest.before,
    after: current.after,
    previous: oldest.previous,
    undoIds,
  }
}

type Plan = ReturnType<typeof plan>

// A parent may have become a link since the original tool call. Never follow
// it when restoring, and never recreate an absent directory tree on undo.
async function check(root: string, item: Plan, expected: Buffer | null) {
  const conflict = new UndoConflict(
    `「${item.file}」后来有改动，已保留当前内容。`
  )
  const parts = item.file.split("/")
  let dir = root
  for (const segment of ["", ...parts.slice(0, -1)]) {
    dir = path.join(dir, segment)
    const parent = await fs.lstat(dir).catch(() => undefined)
    if (!parent?.isDirectory() || parent.isSymbolicLink()) throw conflict
  }
  const target = path.join(root, item.file)
  const stat = await fs.lstat(target).catch((err) => {
    if (err.code === "ENOENT") return null
    throw err
  })
  if (expected === null) {
    if (stat) throw conflict
  } else if (
    !stat?.isFile() ||
    stat.nlink !== 1 ||
    stat.size !== expected.length ||
    !(await fs.readFile(target)).equals(expected)
  )
    throw conflict
  return target
}

async function restore(root: string, item: Plan, rollback = false) {
  const expected = rollback ? item.before : item.after
  const content = rollback ? item.after : item.before
  const target = await check(root, item, expected)
  if (same(content, expected)) return
  if (content === null) return fs.unlink(target)
  if (expected === null)
    return fs.writeFile(target, content, { flag: "wx", mode: 0o600 })

  // Never truncate an existing file if staging the replacement fails.
  const temp = path.join(path.dirname(target), ".undo-" + randomUUID())
  const { mode } = await fs.lstat(target)
  const handle = await fs.open(temp, "wx", mode)
  try {
    try {
      await handle.writeFile(content)
    } finally {
      await handle.close()
    }
    await check(root, item, expected)
    await fs.rename(temp, target)
  } catch (error) {
    await fs.unlink(temp).catch(() => {})
    throw error
  }
}

export function undoChanges(root: string, changes: UndoRequest[]) {
  return mutateWorkspace(async () => {
    if (
      !changes.length ||
      new Set(changes.map((c) => key(c.path))).size !== changes.length
    )
      throw new UndoConflict("请重新选择要撤销的文件。")
    const plans = changes.map(plan)
    for (const item of plans) await check(root, item, item.after)

    const applied: Plan[] = []
    try {
      for (const item of plans) {
        await restore(root, item)
        applied.push(item)
      }
    } catch (failure) {
      const recovery = await Promise.allSettled(
        applied.map((item) => restore(root, item, true))
      )
      if (recovery.some((r) => r.status === "rejected"))
        throw new UndoConflict("部分文件未能还原，请在工作区核对当前内容。")
      throw failure
    }

    for (const item of plans) {
      for (const id of item.undoIds) journal.entries.delete(id)
      if (item.previous && journal.entries.has(item.previous))
        journal.heads.set(key(item.file), item.previous)
      else journal.heads.delete(key(item.file))
    }
    return { reverted: true, paths: plans.map((p) => p.file) }
  })
}
