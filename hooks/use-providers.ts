"use client"

import * as React from "react"
import { type GatewayModel, effectiveWindow } from "@/lib/models"
import { modelWindow, type ModelWindows } from "@/lib/model-windows"
import {
  type ProviderCatalog,
  type ProviderId,
  PROVIDER_NAMES,
} from "@/lib/provider-types"

export interface ModelCheck {
  connected: boolean
  configured?: boolean
  error?: string
  models?: GatewayModel[]
  contextWindows?: ModelWindows
}
export type CheckProvider = (
  id: ProviderId,
  fetchModels?: boolean
) => Promise<ModelCheck>
type Results = Partial<Record<ProviderId, ModelCheck>>

export function useProviders(id: ProviderId, models: GatewayModel[]) {
  const [catalog, setCatalog] = React.useState<ProviderCatalog>({
    locked: true,
    providers: [],
  })
  const [checks, setChecks] = React.useState<Results>({})
  const [workspaceRoot, setWorkspaceRoot] = React.useState("")
  const requests = React.useRef(new Map<ProviderId, AbortController>())

  const check = React.useCallback<CheckProvider>(
    (provider, fetchModels = false) => {
      requests.current.get(provider)?.abort()
      const request = new AbortController()
      requests.current.set(provider, request)
      const params = new URLSearchParams(
        fetchModels ? { fetch: "1" } : { check: "1" }
      )
      if (provider !== "siliconflow") params.set("provider", provider)
      return fetch("/api/models?" + params, {
        cache: "no-store",
        signal: request.signal,
      })
        .then((r) => r.json())
        .catch(() => ({
          connected: false,
          error: "无法连接本地服务，请稍后再试。",
        }))
        .then((data) => {
          if (request.signal.aborted)
            return { connected: false, error: "已取消上一次检测。" }
          requests.current.delete(provider)
          if (Array.isArray(data.providers))
            setCatalog({ locked: !!data.locked, providers: data.providers })
          if (data.workspaceRoot) setWorkspaceRoot(data.workspaceRoot)
          const result: ModelCheck = {
            connected: !!data.connected,
            configured: data.configured,
            error: data.error,
            contextWindows: data.contextWindows,
          }
          setChecks((previous) => ({
            ...previous,
            [provider]: {
              ...result,
              contextWindows:
                result.contextWindows ?? previous[provider]?.contextWindows,
            },
          }))
          return { ...result, models: data.models }
        })
    },
    []
  )

  React.useEffect(() => {
    const pending = requests.current
    // An unreachable upstream must not delay opening local settings.
    const controller = new AbortController()
    fetch("/api/providers", { cache: "no-store", signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data.providers)) {
          setCatalog((previous) =>
            previous.providers.length ? previous : data
          )
        }
      })
      .catch(() => {}) // The connection check also supplies the catalog or an error.
    return () => {
      controller.abort()
      for (const req of pending.values()) req.abort()
    }
  }, [])

  React.useEffect(() => {
    void check(id)
  }, [check, id])

  function updated(next: ProviderCatalog, changed: ProviderId) {
    for (const req of requests.current.values()) req.abort()
    setCatalog(next)
    setChecks((prev) => ({ ...prev, [changed]: undefined }))
    void check(changed)
    if (id !== changed && !checks[id]) void check(id)
  }

  const effectiveModels = React.useMemo(
    () =>
      models.map((m) => {
        const provider = m.provider ?? "siliconflow"
        const info = catalog.providers.find((p) => p.id === provider)
        const windows = checks[provider]?.contextWindows
        const officialWindow =
          provider === "siliconflow"
            ? modelWindow(m.id, windows)
            : windows?.[m.id]
        return {
          ...m,
          provider,
          providerName: info?.name ?? PROVIDER_NAMES[provider],
          configured: info?.configured ?? checks[provider]?.configured,
          thinkingStyle:
            info?.thinkingStyle ??
            (provider === "siliconflow" ? "siliconflow_budget" : "none"),
          officialWindow,
          contextWindow: effectiveWindow(officialWindow, m.customWindow),
        }
      }),
    [models, catalog, checks]
  )

  const status = checks[id]
  const active = catalog.providers.find((p) => p.id === id)
  const apiStatus = {
    ...catalog,
    id,
    workspaceRoot,
    provider: active?.name ?? PROVIDER_NAMES[id],
    configured: active?.configured ?? status?.configured ?? false,
    connected: !!status?.connected,
    loading: !status,
    error: status?.error,
  }
  return {
    apiStatus,
    check,
    updated,
    effectiveModels,
    reload: () => {
      void check(id)
    },
  }
}
export type ApiStatus = ReturnType<typeof useProviders>["apiStatus"]
