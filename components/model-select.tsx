"use client"

import { ChevronDownIcon } from "lucide-react"

import {
  CONTEXT_BUDGETS,
  THINKING_MODES,
  isContextBudget,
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

function SettingSubmenu({
  label,
  value,
  children,
}: {
  label: string
  value: string
  children: React.ReactNode
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger delay={0}>
        <span className="shrink-0">{label}</span>
        <span className="text-muted-foreground ml-auto min-w-0 truncate">
          {value}
        </span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent
        side="right"
        align="start"
        sideOffset={8}
        collisionAvoidance={{
          side: "shift",
          align: "shift",
          fallbackAxisSide: "none",
        }}
      >
        {children}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

export function ModelSelect({
  models,
  value,
  onValueChange,
  thinkingMode = "medium",
  onThinkingModeChange,
  contextBudget = 300_000,
  onContextBudgetChange,
}: {
  models: GatewayModel[]
  value: string
  onValueChange: (value: string) => void
  thinkingMode?: ThinkingMode
  onThinkingModeChange?: (mode: ThinkingMode) => void
  contextBudget?: ContextBudget
  onContextBudgetChange?: (budget: ContextBudget) => void
}) {
  const current = models.find((model) => model.id === value) ?? models[0]
  const modelName = current?.name ?? (value || "未添加模型")
  const effort =
    THINKING_MODES.find((mode) => mode.value === thinkingMode) ??
    THINKING_MODES[0]
  const budget =
    CONTEXT_BUDGETS.find((item) => item.value === contextBudget) ??
    CONTEXT_BUDGETS[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <InputGroupButton
            size="sm"
            variant="ghost"
            aria-label={`模型 ${modelName}，思考 ${effort.label}`}
            className="text-foreground/90 hover:bg-foreground/10 hover:text-foreground aria-expanded:bg-foreground/10 aria-expanded:text-foreground h-7 max-w-60 gap-1.5 rounded-full px-2 text-xs font-normal dark:hover:bg-foreground/15 dark:aria-expanded:bg-foreground/15"
          />
        }
      >
        <span className="min-w-0 truncate">{modelName}</span>
        <span className="bg-foreground/8 text-muted-foreground shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none">
          {effort.label}
        </span>
        <ChevronDownIcon className="size-3 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        sideOffset={8}
        className="w-56"
      >
        {onThinkingModeChange && (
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
        {onContextBudgetChange && (
          <SettingSubmenu label="上下文" value={budget.label}>
            <DropdownMenuRadioGroup
              value={String(contextBudget)}
              onValueChange={(next) => {
                const picked = Number(next)
                if (isContextBudget(picked)) onContextBudgetChange(picked)
              }}
            >
              <DropdownMenuGroup>
                {CONTEXT_BUDGETS.map((item) => (
                  <DropdownMenuRadioItem
                    key={item.value}
                    value={String(item.value)}
                    closeOnClick
                  >
                    {item.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuRadioGroup>
          </SettingSubmenu>
        )}
        <SettingSubmenu label="模型" value={modelName}>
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
                models.map((model) => (
                  <DropdownMenuRadioItem
                    key={model.id}
                    value={model.id}
                    closeOnClick
                  >
                    {model.name}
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
