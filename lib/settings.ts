import { savePreference } from "@/lib/preferences"
import { isProviderId, modelKey } from "@/lib/provider-types"
import {
  isModelAllowed,
  validCustomWindow,
  type GatewayModel,
} from "@/lib/models"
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
              !isModelAllowed(model.id) ||
              (model.provider !== undefined && !isProviderId(model.provider)) ||
              typeof model?.name !== "string"
            ) {
              return []
            }
            return [
              {
                id: model.id,
                name: model.name,
                provider: model.provider ?? "siliconflow",
                pinned: model.pinned === true,
                customWindow: validCustomWindow(model.customWindow)
                  ? model.customWindow
                  : undefined,
              },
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
  const { userName, customModels, defaultModelId, permissionMode, planMode } =
    settings
  savePreference(
    SETTINGS_STORAGE_KEY,
    JSON.stringify({
      userName,
      defaultModelId,
      permissionMode,
      planMode,
      customModels: customModels.map(
        ({ id, name, provider, pinned, customWindow }) => ({
          id,
          name,
          provider,
          pinned,
          customWindow,
        })
      ),
    })
  )
}

export function getEffectiveModels(
  settings: WorkbenchSettings
): GatewayModel[] {
  const seen = new Set<string>()
  return settings.customModels.filter((model) => {
    const key = modelKey(model)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function getDefaultModelId(settings: WorkbenchSettings) {
  const { customModels, defaultModelId } = settings
  return customModels.some((m) => modelKey(m) === defaultModelId)
    ? defaultModelId
    : customModels[0] && modelKey(customModels[0])
}
