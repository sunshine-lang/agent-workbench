import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
} from "idb"
import { z } from "zod"

import { createSessionDraft } from "@/lib/session-draft"
import { type ChatUIMessage } from "@/tools"

export const LEGACY_KEY = "chat-sessions-v1"

const sessionSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  modelId: z.string().min(1).optional(),
  customTitle: z.boolean().optional(),
  pinned: z.boolean().optional(),
  pinnedAt: z.number().optional(),
  updatedAt: z.number(),
  messages: z.array(
    z.custom<ChatUIMessage>((message) => {
      const m = message as Partial<ChatUIMessage> | null
      return (
        typeof m?.id === "string" &&
        (m.role === "user" || m.role === "assistant" || m.role === "system") &&
        Array.isArray(m.parts) &&
        m.parts.every((p) => typeof p?.type === "string")
      )
    })
  ),
})

export type StoredSession = z.infer<typeof sessionSchema>
export type Session = ReturnType<typeof withDraft>

export function withDraft(s: StoredSession) {
  // A previous reply can identify the model even if the last request failed.
  const lastModel =
    s.modelId ??
    s.messages.findLast(
      (message) =>
        message.role === "assistant" && message.metadata?.usage?.modelId
    )?.metadata?.usage?.modelId
  return {
    ...s,
    modelId: typeof lastModel === "string" && lastModel ? lastModel : undefined,
    pinnedAt: s.pinned && s.pinnedAt === undefined ? s.updatedAt : s.pinnedAt,
    draft: createSessionDraft(),
  }
}

// Keep the v1 JSON format. Whitelist fields so a draft (including unsent
// attachments and its subscriptions) never reaches structuredClone or a backup.
export function storedSession(session: StoredSession): StoredSession {
  const { id, title, modelId, updatedAt, customTitle, pinned, pinnedAt, messages } =
    session
  return { id, title, modelId, updatedAt, customTitle, pinned, pinnedAt, messages }
}

export function parseSessions(json: string): StoredSession[] {
  const sessions = z.array(sessionSchema).parse(JSON.parse(json))
  if (new Set(sessions.map((s) => s.id)).size !== sessions.length) {
    throw new Error("备份中有重复的会话编号。")
  }
  return sessions
}

interface HistoryDB extends DBSchema {
  sessions: { key: string; value: StoredSession }
  // Insertion order keeps the same initial conversation across reloads.
  meta: { key: "order"; value: Map<string, string> }
}

type Database = IDBPDatabase<HistoryDB>
type Versions = Map<string, string>

export class SessionConflict extends Error {}

// Abort also on synchronous errors, e.g. a failed structured clone.
async function transaction<T>(
  db: Database,
  run: (
    rows: IDBPObjectStore<
      HistoryDB,
      ["sessions", "meta"],
      "sessions",
      "readwrite"
    >,
    versions: Versions | undefined
  ) => Promise<{ versions: Versions; result: T }>
) {
  const tx = db.transaction(["sessions", "meta"], "readwrite")
  try {
    const meta = tx.objectStore("meta")
    const current = await meta.get("order")
    const { versions, result } = await run(tx.objectStore("sessions"), current)
    if (versions !== current) await meta.put(versions, "order")
    await tx.done
    return { versions, result }
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // A failed request may have already aborted the transaction.
    }
    await tx.done.catch(() => {})
    throw error
  }
}

async function load(db: Database) {
  let legacy: string | null = null
  const data = await transaction(db, async (rows, order) => {
    if (order) {
      const all = await rows.getAll()
      const byId = new Map(all.map((s) => [s.id, s]))
      if (
        byId.size !== order.size ||
        [...order.keys()].some((id) => !byId.has(id))
      ) {
        throw new Error("会话索引不完整")
      }
      return {
        versions: order,
        result: [...order.keys()].map((id) => byId.get(id)!),
      }
    }

    // The read/write transaction serializes first launch in multiple tabs.
    legacy = localStorage.getItem(LEGACY_KEY)
    const sessions = legacy === null ? [] : parseSessions(legacy)
    const versions: Versions = new Map()
    for (const session of sessions) {
      await rows.add(session)
      versions.set(session.id, crypto.randomUUID())
    }
    return { versions, result: sessions }
  })
  // Only clear the exact copy we migrated after tx.done confirmed the commit.
  if (legacy !== null && localStorage.getItem(LEGACY_KEY) === legacy) {
    localStorage.removeItem(LEGACY_KEY)
  }
  return data
}

export async function openSessionHistory() {
  const db = await openDB<HistoryDB>("agent-workbench", 1, {
    upgrade(database) {
      database.createObjectStore("sessions", { keyPath: "id" })
      database.createObjectStore("meta")
    },
    blocking() {
      db.close()
    },
  })
  const state = await load(db).catch((error) => {
    db.close()
    throw error
  })
  let saved = new Map(state.result.map((s) => [s.id, withDraft(s)]))
  const versions = state.versions

  async function persist(sessions: Session[]) {
    const next = new Map(sessions.map((s) => [s.id, s]))
    const changes = sessions.filter((s) => saved.get(s.id) !== s)
    const removed = [...saved.keys()].filter((id) => !next.has(id))
    if (!changes.length && !removed.length) return

    const committed = await transaction(db, async (rows, current) => {
      // Never silently overwrite a newer edit or deletion in a second tab.
      if (
        !current ||
        [...changes.map((s) => s.id), ...removed].some(
          (id) => current.get(id) !== versions.get(id)
        )
      )
        throw new SessionConflict()

      const added: Versions = new Map()
      for (const s of changes) {
        await rows.put(storedSession(s))
        const target = current.has(s.id) ? current : added
        target.set(s.id, crypto.randomUUID())
      }
      for (const id of removed) {
        await rows.delete(id)
        current.delete(id)
      }
      return { versions: new Map([...added, ...current]), result: undefined }
    })
    // Keep the old version for untouched rows so subsequent edits still
    // detect conflicts if another tab updated them during this save.
    for (const s of changes) versions.set(s.id, committed.versions.get(s.id)!)
    for (const id of removed) versions.delete(id)
    saved = next
  }

  // A failed write leaves the previous baseline intact. Retry always writes
  // the latest pending changes, including failed deletions.
  let tail = Promise.resolve()
  return {
    get sessions() {
      return [...saved.values()]
    },
    save(sessions: Session[]) {
      const write = tail.then(() => persist(sessions))
      tail = write.catch(() => {})
      return write
    },
    close() {
      void tail.then(() => db.close())
    },
  }
}

export type SessionHistory = Awaited<ReturnType<typeof openSessionHistory>>

// SDK validation can change property order. Compare JSON independently of
// that order, only when the imported ID already exists.
function messageContent(messages: ChatUIMessage[]) {
  return JSON.stringify(messages, (_key, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]])
    )
  })
}

export function mergeBackup(current: Session[], incoming: StoredSession[]) {
  const byId = new Map(current.map((s) => [s.id, s]))
  const additions: Session[] = []
  for (const session of incoming) {
    let id = session.id
    const content = byId.has(id) ? messageContent(session.messages) : undefined
    let duplicate = false
    let n = 1
    while (byId.has(id)) {
      const existing = byId.get(id)!
      if (
        messageContent(existing.messages) === content &&
        (existing.title === session.title ||
          existing.title === session.title + "（备份）")
      ) {
        duplicate = true
        break
      }
      id = session.id + "-backup-" + n++
    }
    if (duplicate) continue
    const next = withDraft(
      id === session.id
        ? session
        : {
            ...session,
            id,
            title: session.title + "（备份）",
            customTitle: true,
          }
    )
    additions.push(next)
    byId.set(id, next)
  }
  return additions
}
