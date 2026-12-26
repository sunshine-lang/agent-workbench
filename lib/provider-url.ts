import { lookup } from "node:dns/promises"
import { request as httpsRequest, type RequestOptions } from "node:https"
import { BlockList, isIP } from "node:net"
import { Readable } from "node:stream"

const reserved = new BlockList()
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  reserved.addSubnet(network, prefix)
reserved.addAddress("168.63.129.16")
reserved.addSubnet("2001::", 23, "ipv6")
reserved.addSubnet("2001:db8::", 32, "ipv6")
reserved.addSubnet("2002::", 16, "ipv6")

function publicAddress(ip: string) {
  if (isIP(ip) === 4) return !reserved.check(ip)
  // Only global unicast. Excludes ULA, mapped IPv4, link-local and NAT64.
  return (
    isIP(ip) === 6 &&
    /^[23][0-9a-f]{3}:/i.test(ip) &&
    !reserved.check(ip, "ipv6")
  )
}

export class ProviderInputError extends Error {}

function invalidURL(): never {
  throw new ProviderInputError(
    "请使用 HTTPS 公网地址，或通过 HTTP 连接 localhost、127.0.0.1、[::1]。地址不能包含凭据、查询参数或片段。"
  )
}

export function validateBaseURL(value: string, admin = false) {
  const input = value.trim()
  if (
    input.length > 2048 ||
    /[\\\s?#]/.test(input) ||
    !/^https?:\/\/[^/]/i.test(input)
  )
    invalidURL()
  let url: URL
  try {
    url = new URL(input)
  } catch {
    invalidURL()
  }
  const authority = input.split("/")[2]
  if (
    url.username ||
    url.password ||
    authority.includes("@") ||
    url.port === "0"
  )
    invalidURL()
  if (!admin) {
    const host = url.hostname.replace(/^\[|\]$/g, "")
    if (url.protocol === "http:") {
      // Compare the original authority too. URL normalizes hex, octal and short IPv4.
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(authority))
        invalidURL()
    } else if (isIP(host)) {
      if (!publicAddress(host)) invalidURL()
    } else if (
      host.length > 253 ||
      !host.includes(".") ||
      /\.(localhost|local|internal|lan|home|localdomain)$/.test(host) ||
      !host
        .split(".")
        .every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
    )
      invalidURL()
  }
  return url.href.replace(/\/+$/, "")
}

// A browser-configured HTTPS endpoint must resolve to public addresses.
// Bind the approved result to the request and retain the original TLS name.
export async function gatewayRoute(
  baseURL: string,
  customHost: boolean
): Promise<{ address?: string }> {
  if (!customHost) return {}
  const url = new URL(validateBaseURL(baseURL))
  if (url.protocol === "http:" || isIP(url.hostname.replace(/^\[|\]$/g, "")))
    return {}
  const addresses = await lookup(url.hostname, { all: true })
  if (
    !addresses.length ||
    addresses.some(({ address }) => !publicAddress(address))
  )
    invalidURL()
  return {
    address: (addresses.find((a) => a.family === 4) ?? addresses[0]).address,
  }
}

export function providerFetch(route: {
  baseURL: string
  address?: string
}): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input)
    if (url.origin !== new URL(route.baseURL).origin) invalidURL()
    if (!route.address)
      return fetch(input, { ...init, cache: "no-store", redirect: "error" })
    const headers = new Headers(init?.headers)
    headers.delete("proxy-authorization")
    headers.set("host", url.host)
    const options: RequestOptions = {
      hostname: route.address,
      servername: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: init?.method ?? "GET",
      headers: Object.fromEntries(headers),
      signal: init?.signal ?? undefined,
      agent: false,
      timeout: 90000,
    }
    return new Promise<Response>((resolve, reject) => {
      const req = httpsRequest(options, (res) => {
        const status = res.statusCode ?? 500
        if (status < 200 || status > 599 || (status >= 300 && status < 400)) {
          res.destroy()
          reject(new Error("网关返回异常状态或重定向。"))
          return
        }
        const headers = new Headers()
        for (const [name, value] of Object.entries(res.headers)) {
          if (value) headers.set(name, String(value))
        }
        const empty = status === 204 || status === 205
        if (empty) res.resume()
        resolve(
          new Response(empty ? null : (Readable.toWeb(res) as ReadableStream), {
            status,
            headers,
          })
        )
      })
      req.on("error", reject)
      req.on("timeout", () => req.destroy(new Error("请求超时。")))
      req.end(init?.body ?? undefined)
    })
  }
}
