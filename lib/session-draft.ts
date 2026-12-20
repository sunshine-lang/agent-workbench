export interface LocalAttachment {
  id: string
  name: string
  mediaType: string
  size: number
  kind: "image" | "text"
  data: string
}

export interface DraftContent {
  input: string
  attachedFiles: string[]
  localAttachments: LocalAttachment[]
  editingMessageId?: string
  pendingReads: number
}

function emptyDraft(): DraftContent {
  return { input: "", attachedFiles: [], localAttachments: [], pendingReads: 0 }
}

// Each session owns a draft. Only its composer subscribes to keystrokes.
export function createSessionDraft() {
  let content = emptyDraft()
  const listeners = new Set<() => void>()

  function update(patch: Partial<DraftContent>) {
    content = { ...content, ...patch }
    for (const listener of listeners) listener()
  }

  return {
    // Omit unsent text and files from saved sessions and JSON exports.
    toJSON: () => undefined,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    getSnapshot: () => content,
    update,
    attach(path: string) {
      if (!content.attachedFiles.includes(path)) {
        update({ attachedFiles: [...content.attachedFiles, path] })
      }
    },
    hasContent() {
      return Boolean(
        content.input ||
        content.editingMessageId ||
        content.attachedFiles.length ||
        content.localAttachments.length ||
        content.pendingReads
      )
    },
    clear() {
      content = emptyDraft()
      for (const listener of listeners) listener()
    },
  }
}

export type SessionDraft = ReturnType<typeof createSessionDraft>
