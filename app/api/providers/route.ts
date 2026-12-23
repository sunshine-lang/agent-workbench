import {
  getProviderCatalog,
  providerError,
  providersLocked,
  updateProvider,
} from "@/lib/providers"
import { clearProviderWindows } from "@/lib/provider-models"
import { isProviderId } from "@/lib/provider-types"

export function GET() {
  try {
    return Response.json(getProviderCatalog(), {
      headers: { "Cache-Control": "no-store" },
    })
  } catch (error) {
    return providerError(error)
  }
}

async function change(req: Request, reset: boolean) {
  if (providersLocked()) {
    return Response.json(
      { locked: true, error: "WORKBENCH_LOCK_PROVIDERS=1，厂商配置已锁定。" },
      { status: 403 }
    )
  }
  const url = new URL(req.url)
  const origin = req.headers.get("origin")
  // Next can reconstruct req.url with "localhost" for a request to 127.0.0.1.
  // The browser's Host header retains the actual site and port.
  const host = req.headers.get("host") ?? url.host
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ||
    (origin && origin !== url.protocol + "//" + host) ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return Response.json({ error: "请在本机工作台更改设置。" }, { status: 403 })
  let input
  try {
    input =
      reset && url.searchParams.has("provider")
        ? { provider: url.searchParams.get("provider") }
        : await req.json()
  } catch {
    return Response.json({ error: "无效的配置请求。" }, { status: 400 })
  }
  try {
    updateProvider(input, reset)
    if (isProviderId(input.provider)) clearProviderWindows(input.provider)
    return GET()
  } catch (error) {
    return providerError(error)
  }
}

export function PUT(req: Request) {
  return change(req, false)
}

export function DELETE(req: Request) {
  return change(req, true)
}
