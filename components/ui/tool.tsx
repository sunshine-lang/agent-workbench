"use client"

import * as React from "react"

import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block"
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace"

/**
 * Official Tool pattern: a Trace line while the call runs, and a
 * collapsible line plus Code Block once it has output.
 * https://ui.shadcn.com/docs/ai-elements/base/tool.md
 */
export function Tool({
  state,
  streaming,
  icon,
  title,
  runningTitle,
  failedTitle,
  deniedTitle,
  description,
  failed = false,
  denied = false,
  defaultOpen,
  children,
}: {
  state: string
  streaming: boolean
  icon: React.ReactNode
  title: React.ReactNode
  runningTitle?: React.ReactNode
  failedTitle?: React.ReactNode
  deniedTitle?: React.ReactNode
  description?: React.ReactNode
  failed?: boolean
  denied?: boolean
  defaultOpen?: boolean
  children?: React.ReactNode
}) {
  if (denied) {
    return (
      <TraceLine>
        <TraceIcon>{icon}</TraceIcon>
        <TraceTitle>{deniedTitle ?? title}</TraceTitle>
      </TraceLine>
    )
  }

  if (state === "approval-requested" || state === "approval-responded") {
    return (
      <TraceLine>
        <TraceIcon>{icon}</TraceIcon>
        <TraceTitle>{title}</TraceTitle>
        <TraceDescription>
          {state === "approval-requested" ? "等待确认" : "已提交决定"}
        </TraceDescription>
      </TraceLine>
    )
  }

  const settled = state === "output-available" || state === "output-error"
  if (!settled) {
    return (
      <TraceLine status={streaming ? "running" : "error"}>
        <TraceIcon>{icon}</TraceIcon>
        <TraceTitle>
          {streaming ? (runningTitle ?? title) : (failedTitle ?? title)}
        </TraceTitle>
        {description}
      </TraceLine>
    )
  }

  if (!children) {
    return (
      <TraceLine status={failed ? "error" : undefined}>
        <TraceIcon>{icon}</TraceIcon>
        <TraceTitle>{failed ? (failedTitle ?? title) : title}</TraceTitle>
        {description}
      </TraceLine>
    )
  }

  return (
    <TraceCollapsible defaultOpen={defaultOpen ?? failed}>
      <TraceCollapsibleTrigger>
        <TraceLine status={failed ? "error" : undefined}>
          <TraceIcon>{icon}</TraceIcon>
          <TraceTitle>{failed ? (failedTitle ?? title) : title}</TraceTitle>
          {description}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>{children}</TraceCollapsibleContent>
    </TraceCollapsible>
  )
}

export function ToolOutput({
  failed = false,
  children,
}: {
  failed?: boolean
  children: React.ReactNode
}) {
  return (
    <CodeBlock size="sm" variant={failed ? "destructive" : "default"}>
      <CodeBlockContent wrap className="max-h-64">
        {children}
      </CodeBlockContent>
    </CodeBlock>
  )
}

export function ToolDescription({
  children,
}: {
  children: React.ReactNode
}) {
  return <TraceDescription>{children}</TraceDescription>
}
