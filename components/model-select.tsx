"use client"

import { BrainIcon, ChevronDownIcon, SparklesIcon } from "lucide-react"

import {
  THINKING_MODES,
  type GatewayModel,
  type ThinkingMode,
} from "@/lib/models"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const SHORT_THINKING_LABEL: Record<ThinkingMode, string> = {
  auto: "",
  off: "极速",
  low: "轻度",
  medium: "标准",
  high: "深度",
}

export function ModelSelect({
  models,
  value,
  onValueChange,
  thinkingMode = "auto",
  onThinkingModeChange,
}: {
  models: GatewayModel[]
  value: string
  onValueChange: (value: string) => void
  thinkingMode?: ThinkingMode
  onThinkingModeChange?: (mode: ThinkingMode) => void
}) {
  const current = models.find((m) => m.id === value) ?? models[0]
  const shortThinking = SHORT_THINKING_LABEL[thinkingMode]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="选择模型与思考强度"
            className="text-foreground/90 hover:text-foreground h-7 max-w-52 gap-1.5 rounded-full px-2.5 text-xs font-medium"
          />
        }
      >
        <SparklesIcon className="size-3.5 shrink-0 opacity-75" />
        <span className="truncate">{current?.name ?? value}</span>
        {shortThinking && (
          <span className="text-muted-foreground shrink-0 font-normal">
            {shortThinking}
          </span>
        )}
        <ChevronDownIcon className="text-muted-foreground size-3.5 shrink-0" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        side="top"
        align="end"
        sideOffset={8}
        className="w-64"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>模型</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={value}
            onValueChange={(next) => {
              if (typeof next === "string") onValueChange(next)
            }}
          >
            {models.map((model) => (
              <DropdownMenuRadioItem key={model.id} value={model.id}>
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">
                    {model.name}
                  </div>
                  <div className="text-muted-foreground truncate font-mono text-[10px]">
                    {model.id}
                  </div>
                </div>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>

        {onThinkingModeChange && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="text-xs">
                <BrainIcon className="size-3.5" />
                <span>思考强度</span>
                <span className="text-muted-foreground ml-auto pr-1 text-[11px]">
                  {THINKING_MODES.find((m) => m.value === thinkingMode)?.label}
                </span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-56">
                <DropdownMenuRadioGroup
                  value={thinkingMode}
                  onValueChange={(next) => {
                    if (typeof next === "string") {
                      onThinkingModeChange(next as ThinkingMode)
                    }
                  }}
                >
                  {THINKING_MODES.map((mode) => (
                    <DropdownMenuRadioItem key={mode.value} value={mode.value}>
                      <div className="flex flex-col">
                        <span className="text-xs">{mode.label}</span>
                        <span className="text-muted-foreground text-[11px]">
                          {mode.description}
                        </span>
                      </div>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
