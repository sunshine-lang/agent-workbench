"use client"

import { ChevronDownIcon, SparklesIcon } from "lucide-react"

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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const SHORT_THINKING_LABEL: Record<ThinkingMode, string> = {
  auto: "",
  low: "低",
  medium: "中",
  high: "高",
  off: "关闭",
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
        <span className="truncate">
          {current?.name ?? (value || "未添加模型")}
        </span>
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
            {models.length === 0 ? (
              <DropdownMenuLabel>请先在设置里添加模型</DropdownMenuLabel>
            ) : (
              models.map((model) => (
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
              ))
            )}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>

        {onThinkingModeChange && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>思考强度</DropdownMenuLabel>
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
                    <div className="flex min-w-0 items-baseline gap-1.5">
                      <span className="shrink-0 text-xs">{mode.label}</span>
                      <span className="text-muted-foreground truncate text-[11px]">
                        {mode.description}
                      </span>
                    </div>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
