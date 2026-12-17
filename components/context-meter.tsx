"use client"

import { type ChatUsageMetadata } from "@/tools"
import { Button } from "@/components/ui/button"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"

function formatTokens(value: number) {
  if (value < 1000) return String(value)
  if (value < 1_000_000) {
    return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`
  }
  return `${(value / 1_000_000).toFixed(2).replace(/\.00$/, "")}M`
}

export function ContextMeter({
  usage,
  limit,
}: {
  usage?: ChatUsageMetadata
  limit: number
}) {
  const input = usage?.input ?? 0
  const output = usage?.output ?? 0
  const reasoning = usage?.reasoning ?? 0
  const used = usage ? Math.max(usage.total, input + output) : 0
  const rawPercent = limit > 0 ? (used / limit) * 100 : 0
  const percent = Math.min(100, Math.round(rawPercent))
  const displayPercent = used > 0 && percent === 0 ? "<1%" : `${percent}%`

  const radius = 6.5
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset =
    circumference - (Math.min(100, rawPercent) / 100) * circumference

  const ringColor =
    percent >= 90
      ? "text-destructive"
      : percent >= 70
        ? "text-amber-500"
        : "text-foreground/70"

  const rows = [
    { label: "输入 (Input)", value: input },
    { label: "输出 (Output)", value: output },
    ...(reasoning > 0 ? [{ label: "思考 (Reasoning)", value: reasoning }] : []),
  ]

  return (
    <HoverCard>
      <HoverCardTrigger
        delay={10}
        closeDelay={100}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`上下文已用 ${displayPercent}`}
            className="text-muted-foreground hover:text-foreground rounded-full"
          />
        }
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 18 18"
          aria-hidden="true"
          className="-rotate-90"
        >
          <circle
            cx="9"
            cy="9"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="opacity-20"
          />
          <circle
            cx="9"
            cy="9"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className={cn("transition-all duration-300", ringColor)}
          />
        </svg>
      </HoverCardTrigger>
      <HoverCardContent
        side="top"
        align="end"
        sideOffset={8}
        className="flex w-64 flex-col gap-3"
      >
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="font-medium">上下文窗口 ({displayPercent})</span>
          <span className="text-muted-foreground font-mono tabular-nums">
            {formatTokens(used)} / {formatTokens(limit)}
          </span>
        </div>
        <Progress value={percent} aria-label="上下文窗口使用率" />
        {usage ? (
          <div className="flex flex-col gap-1 text-xs">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-muted-foreground">{row.label}</span>
                <span className="font-mono tabular-nums">
                  {formatTokens(row.value)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">
            发送消息后将在此显示本轮真实 Token 占用与明细。
          </p>
        )}
      </HoverCardContent>
    </HoverCard>
  )
}
