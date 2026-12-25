import { modelWindow } from "@/lib/model-windows"
import { getSiliconFlowWindows } from "@/lib/siliconflow-catalog"
import { WORKSPACE_ROOT } from "@/lib/workspace-fs"

const SILICONFLOW_BASE = "https://api.siliconflow.cn/v1"

function friendlyName(modelId: string) {
  const short = modelId.includes("/")
    ? modelId.split("/").slice(1).join("/")
    : modelId
  return short.replace(/-/g, " ")
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const fetchRemote = searchParams.get("fetch") === "1"
  const checkLive = searchParams.get("check") === "1"
  const apiKey = process.env.SILICONFLOW_API_KEY?.trim()

  if (!apiKey) {
    return Response.json({
      configured: false,
      connected: false,
      provider: "SiliconFlow",
      baseURL: SILICONFLOW_BASE,
      workspaceRoot: WORKSPACE_ROOT,
      error: "未检测到 SILICONFLOW_API_KEY，请在 .env.local 中配置。",
    })
  }

  if (!fetchRemote && !checkLive) {
    return Response.json({
      configured: true,
      connected: true,
      provider: "SiliconFlow",
      baseURL: SILICONFLOW_BASE,
      workspaceRoot: WORKSPACE_ROOT,
    })
  }

  try {
    const [res, contextWindows] = await Promise.all([
      fetch(`${SILICONFLOW_BASE}/models?type=text&sub_type=chat`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(8000),
      }),
      getSiliconFlowWindows(),
    ])

    if (!res.ok) {
      return Response.json(
        {
          configured: true,
          connected: false,
          provider: "SiliconFlow",
          baseURL: SILICONFLOW_BASE,
          workspaceRoot: WORKSPACE_ROOT,
          error: `硅基流动返回状态 ${res.status}，请检查 API Key 是否有效。`,
        },
        { status: 200 }
      )
    }

    const data = (await res.json()) as {
      data?: Array<{ id?: string }>
    }

    const models = Array.isArray(data.data)
      ? data.data
          .map((item) => item?.id)
          .filter((id): id is string => typeof id === "string" && id.length > 0)
          .map((id) => ({
            id,
            name: friendlyName(id),
            contextWindow: modelWindow(id, contextWindows),
          }))
      : []

    return Response.json({
      configured: true,
      connected: true,
      provider: "SiliconFlow",
      baseURL: SILICONFLOW_BASE,
      workspaceRoot: WORKSPACE_ROOT,
      contextWindows,
      ...(fetchRemote ? { models } : { modelCount: models.length }),
    })
  } catch (err) {
    return Response.json({
      configured: true,
      connected: false,
      provider: "SiliconFlow",
      baseURL: SILICONFLOW_BASE,
      workspaceRoot: WORKSPACE_ROOT,
      error:
        err instanceof Error
          ? `连接失败：${err.message}`
          : "无法连接到硅基流动。",
    })
  }
}
