"use client"

import { Popover } from "@base-ui/react/popover"

import { type GatewayModel } from "@/lib/models"
import { modelKey } from "@/lib/provider-types"
import { type ChatUsageMetadata } from "@/tools"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"

const tokens = new Intl.NumberFormat("zh-CN")

export function ContextMeter({
  usage,
  model,
  limit,
}: {
  usage?: ChatUsageMetadata
  model: GatewayModel
  limit: number
}) {
  const switched = !!usage?.modelId && usage.modelId !== modelKey(model)
  const input = usage?.input ?? 0
  const cachedInput = usage?.cachedInput
  const output = usage?.output ?? 0
  const reasoning = usage?.reasoning ?? 0
  // Input includes cache hits, output includes reasoning. Count each only once.
  const used = Math.max(usage?.total ?? 0, input + output)
  const hasUsage = !switched && used > 0 && limit > 0
  const percent = hasUsage ? Math.min(100, (used / limit) * 100) : 0
  const label = !hasUsage
    ? "暂无用量"
    : percent < 1
      ? "<1%"
      : percent > 99 && percent < 100
        ? ">99%"
        : used > limit
          ? "超出上限"
          : `${Math.round(percent)}%`

  const radius = 6.5
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference * (1 - percent / 100)
  const ringColor =
    percent >= 90
      ? "text-destructive"
      : percent >= 70
        ? "text-amber-500"
        : "text-foreground/70"

  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        delay={100}
        closeDelay={100}
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={hasUsage ? `上下文已用 ${label}` : "上下文暂无用量"}
            className="rounded-full text-muted-foreground hover:text-foreground"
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
            strokeDasharray={hasUsage ? undefined : "2 3"}
            className={hasUsage ? "opacity-20" : "opacity-50"}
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
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="top"
          align="center"
          sideOffset={8}
          className="z-50"
        >
          <Popover.Popup className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-2xl bg-popover p-4 text-sm text-popover-foreground tabular-nums shadow-lg ring-1 ring-foreground/10 outline-none">
            <div className="flex items-center justify-between gap-3">
              <Popover.Title className="font-medium">上下文用量</Popover.Title>
              <span
                className={
                  hasUsage ? ringColor : "text-xs text-muted-foreground"
                }
              >
                {label}
              </span>
            </div>
            {hasUsage ? (
              <>
                <div className="space-y-1.5">
                  <Progress
                    value={percent}
                    aria-label="上下文已用"
                    getAriaValueText={() => label}
                  />
                  <div className="flex justify-between gap-2 text-xs text-muted-foreground">
                    <span>已用 {tokens.format(used)}</span>
                    <span>工作台上限 {tokens.format(limit)}</span>
                  </div>
                </div>
                <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t pt-3 text-right">
                  <dt className="text-left text-muted-foreground">输入</dt>
                  <dd>{tokens.format(input)}</dd>
                  {cachedInput != null && cachedInput <= input && (
                    <>
                      <dt className="pl-3 text-left text-xs text-muted-foreground">
                        其中缓存命中
                      </dt>
                      <dd className="text-xs text-muted-foreground">
                        {tokens.format(cachedInput)}
                      </dd>
                    </>
                  )}
                  <dt className="text-left text-muted-foreground">输出</dt>
                  <dd>{tokens.format(output)}</dd>
                  {reasoning > 0 && (
                    <>
                      <dt className="pl-3 text-left text-xs text-muted-foreground">
                        其中思考
                      </dt>
                      <dd className="text-xs text-muted-foreground">
                        {tokens.format(reasoning)}
                      </dd>
                    </>
                  )}
                </dl>
              </>
            ) : (
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">工作台上限</span>
                <span>{tokens.format(limit)} tokens</span>
              </div>
            )}
            {model.officialWindow && model.officialWindow !== limit && (
              <div className="flex justify-between gap-2 border-t pt-2 text-xs">
                <span className="text-muted-foreground">模型上限</span>
                <span>{tokens.format(model.officialWindow)} tokens</span>
              </div>
            )}
            {model.customWindow &&
              model.contextWindow &&
              model.contextWindow !== limit &&
              model.contextWindow !== model.officialWindow && (
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">自定义上限</span>
                  <span>{tokens.format(model.contextWindow)} tokens</span>
                </div>
              )}
            <Popover.Description className="text-xs leading-relaxed text-muted-foreground">
              {!hasUsage
                ? switched
                  ? "已切换模型，等待新模型返回用量。"
                  : "模型返回用量后，这里会显示统计。"
                : !usage?.limit
                  ? "旧记录按工作台当前上限估算。"
                  : usage.limit !== limit
                    ? `上次调用上限为 ${tokens.format(usage.limit)}，占比按当前上限计算。`
                    : "按上次调用统计，单位为 token。"}
            </Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
