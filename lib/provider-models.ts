import {
  type ModelWindows,
  validWindow,
  modelWindow,
} from "@/lib/model-windows"
import { isModelAllowed, modelName, type GatewayModel } from "@/lib/models"
import { providerFetch } from "@/lib/provider-url"
import type { ResolvedProvider } from "@/lib/providers"
import type { ProviderId } from "@/lib/provider-types"
import { getSiliconFlowWindows } from "@/lib/siliconflow-catalog"

// Cache only public capacities. Never cache a key or a user's list of models.
const catalogs = new Map<
  ProviderId,
  { baseURL: string; expires: number; windows: ModelWindows }
>()

export function clearProviderWindows(id: ProviderId) {
  catalogs.delete(id)
}

export async function listProviderModels(provider: ResolvedProvider) {
  const sf = provider.id === "siliconflow"
  const response = await providerFetch(provider)(
    provider.baseURL + "/models" + (sf ? "?type=text&sub_type=chat" : ""),
    {
      headers: provider.apiKey
        ? { Authorization: "Bearer " + provider.apiKey }
        : {},
      signal: AbortSignal.timeout(8000),
    }
  )
  if (!response.ok) throw new Error("Model list unavailable")
  const { data } = await response.json()
  if (!Array.isArray(data)) throw new Error("Invalid model list")
  const windows: Record<string, number> = Object.assign(
    Object.create(null),
    sf ? await getSiliconFlowWindows() : {}
  )
  const models = new Map<string, GatewayModel>()
  for (const item of data) {
    const id = item?.id
    if (
      typeof id !== "string" ||
      !isModelAllowed(id) ||
      (provider.apiKey && id.includes(provider.apiKey))
    )
      continue
    const size = [
      item.context_length,
      item.context_window,
      item.contextWindow,
      item.max_model_len,
    ].find(validWindow)
    if (size) windows[sf ? id.toLowerCase() : id] = size
    const contextWindow = sf ? modelWindow(id, windows) : windows[id]
    models.set(id, {
      id,
      name: modelName(id),
      provider: provider.id,
      contextWindow,
    })
  }
  catalogs.set(provider.id, {
    windows,
    baseURL: provider.baseURL,
    expires: Date.now() + 15 * 60_000,
  })
  return { models: [...models.values()], contextWindows: windows }
}

// Resolve the ceiling on the server. Some compatible gateways only implement chat.
export async function providerWindow(provider: ResolvedProvider, id: string) {
  const cached = catalogs.get(provider.id)
  const same = cached?.baseURL === provider.baseURL ? cached : undefined
  if (same && same.expires > Date.now()) {
    if (provider.id === "siliconflow") return modelWindow(id, same.windows)
    return same.windows[id]
  }
  if (provider.id === "siliconflow") {
    return modelWindow(
      id,
      id.includes("/") ? await getSiliconFlowWindows() : undefined
    )
  }
  if (!provider.configured) return undefined
  try {
    const { contextWindows } = await listProviderModels(provider)
    return contextWindows[id]
  } catch {
    const windows = same?.windows ?? {}
    catalogs.set(provider.id, {
      windows,
      baseURL: provider.baseURL,
      expires: Date.now() + 60_000,
    })
    return windows[id]
  }
}
