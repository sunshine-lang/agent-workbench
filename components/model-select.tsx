"use client"

import { useMemo } from "react"
import { ChevronDownIcon } from "lucide-react"

import {
  formatBudget,
  getContextLimit,
  getModelProfile,
  supportsThinking,
  THINKING_MODES,
  isThinkingMode,
  type ContextBudget,
  type GatewayModel,
  type ThinkingMode,
} from "@/lib/models"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { InputGroupButton } from "@/components/ui/input-group"
import { modelKey } from "@/lib/provider-types"

export interface ModelPickerProps {
  models: GatewayModel[]
  current?: GatewayModel
  onValueChange: (id: string) => void
}

function SettingSubmenu({
  label,
  value,
  align = "start",
  children,
}: {
  label: string
  value: string
  align?: "start" | "end"
  children: React.ReactNode
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger delay={0}>
        <span className="shrink-0">{label}</span>
        <span className="ml-auto min-w-0 truncate text-muted-foreground">
          {value}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        aria-label={label}
        side="right"
        align={align}
        sideOffset={8}
        collisionAvoidance={{
          side: "flip",
          align: "shift",
          fallbackAxisSide: "start",
        }}
      >
        {children}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

export function ModelSelect({
  models,
  current,
  onValueChange,
  thinkingMode,
  onThinkingModeChange,
  contextBudget,
  onContextBudgetChange,
}: ModelPickerProps & {
  thinkingMode: ThinkingMode
  onThinkingModeChange: (mode: ThinkingMode) => void
  contextBudget: ContextBudget
  onContextBudgetChange: (budget: ContextBudget) => void
}) {
  const value = current ? modelKey(current) : ""
  const showProvider = new Set(models.map((m) => m.provider)).size > 1
  const ambiguous =
    showProvider &&
    current &&
    models.some(
      (model) =>
        model.provider !== current.provider && model.name === current.name
    )
  const modelName =
    current?.name ?? (models.length ? "请重新选择模型" : "未添加模型")
  const label =
    showProvider && current
      ? current.providerName + " / " + modelName
      : modelName
  const profile = getModelProfile(value, current?.contextWindow)
  const effort =
    current &&
    supportsThinking(current.id, current.thinkingStyle, current.provider) &&
    THINKING_MODES.find((mode) => mode.value === thinkingMode)
  const limit = getContextLimit(value, contextBudget, current?.contextWindow)
  // Only change the display order. Older chats still use the first configured model.
  const choices = useMemo(
    () => [
      ...models.filter((m) => m.pinned),
      ...models.filter((m) => !m.pinned),
    ],
    [models]
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <InputGroupButton
            size="sm"
            variant="ghost"
            title={label}
            aria-label={
              effort ? `模型 ${label}，思考 ${effort.label}` : `模型 ${label}`
            }
            className="h-7 max-w-60 min-w-0 shrink gap-1.5 rounded-full px-2 text-xs font-normal text-foreground/90 hover:bg-foreground/10 hover:text-foreground aria-expanded:bg-foreground/10 aria-expanded:text-foreground dark:hover:bg-foreground/15 dark:aria-expanded:bg-foreground/15"
          />
        }
      >
        <span className="min-w-0 truncate">
          {ambiguous && (
            <span className="text-muted-foreground">
              {current.providerName} /{" "}
            </span>
          )}
          {modelName}
        </span>
        {effort && (
          <span className="shrink-0 rounded-full bg-foreground/8 px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
            {effort.label}
          </span>
        )}
        <ChevronDownIcon className="size-3 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        aria-label="模型与上下文"
        side="top"
        align="end"
        sideOffset={8}
        className="w-56"
      >
        {effort && (
          <SettingSubmenu label="思考" value={effort.label}>
            <DropdownMenuRadioGroup
              value={thinkingMode}
              onValueChange={(next) => {
                if (isThinkingMode(next)) onThinkingModeChange(next)
              }}
            >
              <DropdownMenuGroup>
                {THINKING_MODES.map((mode) => (
                  <DropdownMenuRadioItem
                    key={mode.value}
                    value={mode.value}
                    closeOnClick
                  >
                    {mode.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuRadioGroup>
          </SettingSubmenu>
        )}
        {current && (
          <SettingSubmenu
            label="上下文"
            value={
              profile.window
                ? formatBudget(limit)
                : "预估 " + formatBudget(limit)
            }
          >
            <DropdownMenuRadioGroup
              value={limit}
              onValueChange={(next) =>
                onContextBudgetChange(
                  getContextLimit(value, next, current.contextWindow)
                )
              }
            >
              <DropdownMenuGroup>
                {profile.budgets.map((amount) => (
                  <DropdownMenuRadioItem
                    key={amount}
                    value={amount}
                    title={`${amount.toLocaleString("zh-CN")} tokens`}
                    closeOnClick
                  >
                    {formatBudget(amount)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuRadioGroup>
          </SettingSubmenu>
        )}
        <SettingSubmenu label="模型" value={modelName} align="end">
          <DropdownMenuRadioGroup
            value={value}
            onValueChange={(next) => {
              if (typeof next === "string") onValueChange(next)
            }}
          >
            <DropdownMenuGroup>
              {models.length === 0 ? (
                <DropdownMenuLabel>请先在设置里添加模型</DropdownMenuLabel>
              ) : (
                choices.map((model) => (
                  <DropdownMenuRadioItem
                    key={modelKey(model)}
                    value={modelKey(model)}
                    title={model.id}
                    aria-label={
                      showProvider
                        ? model.name + " · " + model.providerName
                        : model.name
                    }
                    className="max-w-[min(20rem,calc(100vw-2rem))] break-all"
                    closeOnClick
                  >
                    {model.name}
                    {showProvider && (
                      <span className="ml-auto truncate text-xs text-muted-foreground">
                        {model.providerName}
                      </span>
                    )}
                  </DropdownMenuRadioItem>
                ))
              )}
            </DropdownMenuGroup>
          </DropdownMenuRadioGroup>
        </SettingSubmenu>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
