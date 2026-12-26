// Browser preferences are optional. A full localStorage must not interrupt
// saving conversation history to IndexedDB.
export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // The in-memory setting still works for the current tab.
  }
}
