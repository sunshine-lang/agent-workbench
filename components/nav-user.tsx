"use client"

import { SettingsIcon } from "lucide-react"

import { Avatar, AvatarBadge, AvatarFallback } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

export type SettingsTab = "models" | "role" | "security" | "appearance"

export interface ApiStatus {
  loading: boolean
  configured: boolean
  connected: boolean
  provider: string
  baseURL: string
  workspaceRoot: string
  error?: string
}

export function NavUser({
  userName,
  apiStatus,
  onOpenSettings,
}: {
  userName: string
  apiStatus: ApiStatus
  onOpenSettings: (tab?: SettingsTab) => void
}) {
  const initial = userName.trim().slice(0, 1).toUpperCase() || "A"

  const statusText = apiStatus.loading
    ? "检测连接中…"
    : apiStatus.connected
      ? `${apiStatus.provider} · 已连接`
      : apiStatus.configured
        ? `${apiStatus.provider} · 连接异常`
        : "未配置 API Key"

  const dotClass = apiStatus.loading
    ? "bg-amber-500"
    : apiStatus.connected
      ? "bg-emerald-500"
      : "bg-red-500"

  return (
    <div className="border-t pt-2">
      <button
        type="button"
        onClick={() => onOpenSettings()}
        className="hover:bg-muted flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors outline-none"
      >
        <Avatar size="default">
          <AvatarFallback className="text-xs font-medium">
            {initial}
          </AvatarFallback>
          <AvatarBadge className={cn(dotClass)} />
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium">{userName}</div>
          <div className="text-muted-foreground truncate text-[11px]">
            {statusText}
          </div>
        </div>
        <SettingsIcon className="text-muted-foreground size-4 shrink-0" />
      </button>
    </div>
  )
}
