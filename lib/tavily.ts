export interface TavilySearchHit {
  title: string
  url: string
  content: string
}

export type TavilySearchOutput =
  | { query: string; results: TavilySearchHit[] }
  | { error: string }

export async function tavilySearch(query: string): Promise<TavilySearchOutput> {
  const apiKey = process.env.TAVILY_API_KEY?.trim()
  if (!apiKey) {
    return { error: "未配置 TAVILY_API_KEY，请在 .env.local 中添加后再搜索。" }
  }

  const trimmed = query.trim().slice(0, 400)
  if (!trimmed) return { error: "搜索词是空的。" }

  let res: Response
  try {
    res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query: trimmed,
        search_depth: "basic",
        topic: "general",
        max_results: 5,
        include_answer: false,
      }),
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    return { error: "连接 Tavily 失败，请稍后再试。" }
  }

  if (!res.ok) {
    return { error: `Tavily 搜索失败（${res.status}）。` }
  }

  const data = (await res.json()) as {
    results?: Array<{ title?: unknown; url?: unknown; content?: unknown }>
  }
  const results = (data.results ?? [])
    .filter(
      (item): item is { title?: unknown; url: string; content?: unknown } =>
        typeof item.url === "string" && item.url.length > 0
    )
    .slice(0, 5)
    .map((item) => ({
      title: typeof item.title === "string" && item.title.trim() ? item.title : item.url,
      url: item.url,
      content: typeof item.content === "string" ? item.content.slice(0, 700) : "",
    }))

  return { query: trimmed, results }
}
