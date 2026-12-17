import { MODELS, type GatewayModel } from "@/lib/models"

export interface RolePreset {
  id: string
  name: string
  description: string
  prompt: string
}

export const ROLE_PRESETS: RolePreset[] = [
  {
    id: "workbench",
    name: "通用工作台",
    description: "读写文件、写网页、整理笔记、执行脚本的默认全能助手",
    prompt: "",
  },
  {
    id: "frontend",
    name: "前端开发助手",
    description: "专注美观的界面排版、响应式布局与流畅交互体验",
    prompt:
      "Focus on clean, modern UI design, accessible semantics, responsive layouts, and polished interactions when building HTML/CSS/JS/React artifacts.",
  },
  {
    id: "writer",
    name: "写作与文档排版",
    description: "擅长结构化 Markdown、提炼重点、润色与文档整理",
    prompt:
      "Focus on clear structure, concise prose, well-formatted Markdown (headings, tables, checklists, callouts), and actionable takeaways.",
  },
  {
    id: "reviewer",
    name: "代码审查专家",
    description: "优先排查 Bug、边界条件、安全隐患并给出最小改动方案",
    prompt:
      "Act as a careful code reviewer. Read relevant workspace files first, prioritize bugs, edge cases, and security issues, and prefer minimal targeted edits.",
  },
]

export interface WorkbenchSettings {
  userName: string
  customModels: GatewayModel[]
  hiddenModelIds: string[]
  temperature: number
  roleId: string
  customSystemPrompt: string
  requireEditApproval: boolean
}

export const DEFAULT_SETTINGS: WorkbenchSettings = {
  userName: "本地工作台",
  customModels: [],
  hiddenModelIds: [],
  temperature: 0.7,
  roleId: "workbench",
  customSystemPrompt: "",
  requireEditApproval: false,
}

const SETTINGS_STORAGE_KEY = "workbench-settings-v1"

export function loadSettings(): WorkbenchSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<WorkbenchSettings>
    return {
      userName:
        typeof parsed.userName === "string" && parsed.userName.trim()
          ? parsed.userName
          : DEFAULT_SETTINGS.userName,
      customModels: Array.isArray(parsed.customModels)
        ? parsed.customModels.filter(
            (m): m is GatewayModel =>
              typeof m?.id === "string" &&
              m.id.trim().length > 0 &&
              typeof m?.name === "string"
          )
        : [],
      hiddenModelIds: Array.isArray(parsed.hiddenModelIds)
        ? parsed.hiddenModelIds.filter((id): id is string => typeof id === "string")
        : [],
      temperature:
        typeof parsed.temperature === "number" &&
        parsed.temperature >= 0 &&
        parsed.temperature <= 1.5
          ? parsed.temperature
          : DEFAULT_SETTINGS.temperature,
      roleId: ROLE_PRESETS.some((r) => r.id === parsed.roleId)
        ? (parsed.roleId as string)
        : DEFAULT_SETTINGS.roleId,
      customSystemPrompt:
        typeof parsed.customSystemPrompt === "string"
          ? parsed.customSystemPrompt
          : "",
      requireEditApproval: Boolean(parsed.requireEditApproval),
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: WorkbenchSettings) {
  if (typeof window === "undefined") return
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
}

export function getEffectiveModels(
  baseModels: GatewayModel[],
  settings: WorkbenchSettings
): GatewayModel[] {
  const hidden = new Set(settings.hiddenModelIds)
  const merged: GatewayModel[] = []
  const seen = new Set<string>()

  for (const m of [...baseModels, ...settings.customModels]) {
    if (hidden.has(m.id) || seen.has(m.id)) continue
    seen.add(m.id)
    merged.push(m)
  }

  return merged.length > 0 ? merged : baseModels.length > 0 ? baseModels : MODELS
}

export function buildExtraSystemPrompt(settings: WorkbenchSettings): string {
  const parts: string[] = []
  const preset = ROLE_PRESETS.find((r) => r.id === settings.roleId)
  if (preset?.prompt) parts.push(preset.prompt)
  if (settings.customSystemPrompt.trim()) {
    parts.push(settings.customSystemPrompt.trim())
  }
  return parts.join("\n\n")
}
