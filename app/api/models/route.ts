import { isProviderId } from "@/lib/provider-types"
import {
  getProviderCatalog,
  providerError,
  resolveProvider,
} from "@/lib/providers"
import { listProviderModels } from "@/lib/provider-models"
import { WORKSPACE_ROOT } from "@/lib/workspace-fs"

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get("provider") ?? "siliconflow"
  if (!isProviderId(id))
    return Response.json({ error: "未知的模型厂商。" }, { status: 400 })
  let catalog
  try {
    catalog = getProviderCatalog()
  } catch (error) {
    return providerError(error)
  }
  const status = catalog.providers.find((p) => p.id === id)!
  const reply = (connected: boolean, extra = {}) =>
    Response.json(
      {
        ...catalog,
        configured: status.configured,
        connected,
        provider: status.name,
        providerId: id,
        baseURL: status.baseURL,
        workspaceRoot: WORKSPACE_ROOT,
        ...extra,
      },
      { headers: { "Cache-Control": "no-store" } }
    )
  if (!status.configured)
    return reply(false, {
      error: "请先配置 " + status.name + " 的地址和密钥。",
    })
  const fetchRemote = searchParams.get("fetch") === "1"
  if (!fetchRemote && searchParams.get("check") !== "1") return reply(false)
  try {
    const { models, contextWindows } = await listProviderModels(
      await resolveProvider(id)
    )
    return reply(true, {
      contextWindows,
      ...(fetchRemote ? { models } : { modelCount: models.length }),
    })
  } catch {
    return reply(false, {
      error:
        "无法读取 " + status.name + " 的模型列表，请检查地址、密钥及访问权限。",
    })
  }
}
