"use client"

import * as React from "react"

import { StatusIcon } from "@/components/status-icon"
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"

export function ChainOfThought({
  stepCount,
  failedCount,
  running,
  totalReasoningMs,
  children,
}: {
  stepCount: number
  failedCount: number
  running: boolean
  totalReasoningMs?: number
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState<boolean>()
  const status = running ? "running" : failedCount > 0 ? "error" : undefined

  const title = running
    ? `正在执行任务（已进行 ${stepCount} 步）`
    : failedCount > 0
      ? `执行了 ${stepCount} 个步骤，${failedCount} 项未完成`
      : `已完成 ${stepCount} 个步骤`

  const durationSec =
    !running && totalReasoningMs && totalReasoningMs > 0
      ? Math.max(1, Math.round(totalReasoningMs / 1000))
      : undefined

  return (
    <Trace>
      <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
        <TraceCollapsibleTrigger>
          <TraceLine status={status}>
            <TraceIcon>
              <StatusIcon status={status} />
            </TraceIcon>
            <TraceTitle>{title}</TraceTitle>
            {durationSec !== undefined && (
              <TraceDescription>思考 {durationSec}s</TraceDescription>
            )}
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent keepMounted>
          <Trace>{children}</Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  )
}
