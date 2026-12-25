import { isModelAllowed } from "@/lib/models"
import { type ModelWindows, validWindow } from "@/lib/model-windows"

// /v1/models returns IDs only. The public model directory includes exact
// contextLen values. Read its serialized data, never execute the page scripts.
const DIRECTORY = "https://cloud.siliconflow.cn/open/models?types=chat"
const REFRESH_MS = 6 * 60 * 60 * 1000
const RETRY_MS = 5 * 60 * 1000

export function parseModelWindows(html: string): ModelWindows {
  const chunks: string[] = []
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const push = match[1]
      .trim()
      .match(/^self\.__next_f\.push\((\[1,[\s\S]*\])\);?$/)
    if (!push) continue
    try {
      const [, chunk] = JSON.parse(push[1])
      if (typeof chunk === "string") chunks.push(chunk)
    } catch {
      // Ignore malformed or unrelated chunks.
    }
  }

  const windows: Record<string, number> = Object.create(null)
  for (const line of chunks.join("").split("\n")) {
    if (!line.includes('"contextLen"')) continue
    try {
      JSON.parse(line.slice(line.indexOf(":") + 1), (key, value) => {
        if (key === "models" && Array.isArray(value)) {
          for (const model of value) {
            if (model?.subType !== "chat" || model.status === "disable")
              continue
            const { modelName, contextLen } = model
            if (
              typeof modelName === "string" &&
              isModelAllowed(modelName) &&
              validWindow(contextLen)
            ) {
              windows[modelName.toLowerCase()] = contextLen
            }
          }
        }
        return value
      })
    } catch {
      // Other stream records need not be JSON.
    }
  }
  return windows
}

async function loadDirectory() {
  const response = await fetch(DIRECTORY, {
    redirect: "error",
    signal: AbortSignal.timeout(4500),
    next: { revalidate: REFRESH_MS / 1000 },
  })
  if (!response.ok) throw new Error("Model directory unavailable")
  const windows = parseModelWindows(await response.text())
  if (!Object.keys(windows).length)
    throw new Error("No model windows in directory")
  return windows
}

// Keep only validated sizes in memory. Share in-flight requests and retain
// the last successful result if the directory is unavailable or changes.
export function createWindowCatalog(load = loadDirectory) {
  let windows: ModelWindows = {}
  let expires = 0
  let pending: Promise<ModelWindows> | undefined
  return async function getWindows() {
    if (Date.now() < expires) return windows
    pending ??= load()
      .then((next) => {
        windows = next
        expires = Date.now() + REFRESH_MS
        return windows
      })
      .catch(() => {
        expires = Date.now() + RETRY_MS
        return windows
      })
      .finally(() => {
        pending = undefined
      })
    return pending
  }
}

export const getSiliconFlowWindows = createWindowCatalog()
