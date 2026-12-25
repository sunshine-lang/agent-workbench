import { type GatewayModel } from "@/lib/models"
import { normalizePermissionMode, type PermissionMode } from "@/lib/permissions"

export interface WorkbenchSettings {
  userName: string
  customModels: GatewayModel[]
  defaultModelId?: string
  permissionMode: PermissionMode
  planMode: boolean
}

export const DEFAULT_SETTINGS: WorkbenchSettings = {
  userName: "本地工作台",
  customModels: [],
  permissionMode: "assist",
  planMode: false,
}

const SETTINGS_STORAGE_KEY = "workbench-settings-v1"

export function loadSettings(): WorkbenchSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as {
      userName?: unknown
      customModels?: unknown
      defaultModelId?: unknown
      permissionMode?: unknown
      planMode?: unknown
      requireEditApproval?: unknown
    }
    const savedMode = parsed.requireEditApproval
      ? "strict"
      : parsed.permissionMode
    return {
      userName:
        typeof parsed.userName === "string" && parsed.userName.trim()
          ? parsed.userName
          : DEFAULT_SETTINGS.userName,
      customModels: Array.isArray(parsed.customModels)
        ? parsed.customModels.flatMap((model) => {
            if (
              typeof model?.id !== "string" ||
              model.id.trim().length === 0 ||
              typeof model?.name !== "string"
            ) {
              return []
            }
            return [
              { id: model.id, name: model.name, pinned: model.pinned === true },
            ]
          })
        : [],
      defaultModelId:
        typeof parsed.defaultModelId === "string"
          ? parsed.defaultModelId
          : undefined,
      permissionMode: normalizePermissionMode(savedMode),
      planMode: parsed.planMode === true || parsed.permissionMode === "plan",
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: WorkbenchSettings) {
  if (typeof window === "undefined") return
  savePreference(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
}

// Browser preferences are optional. A full localStorage must not interrupt
// saving conversation history to IndexedDB.
export function savePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // The in-memory setting still works for the current tab.
  }
}

export function getEffectiveModels(
  settings: WorkbenchSettings
): GatewayModel[] {
  const seen = new Set<string>()
  return settings.customModels.filter((model) => {
    if (seen.has(model.id)) return false
    seen.add(model.id)
    return true
  })
}

export function getDefaultModelId(settings: WorkbenchSettings) {
  const { customModels, defaultModelId } = settings
  return customModels.some((m) => m.id === defaultModelId)
    ? defaultModelId
    : customModels[0]?.id
}
