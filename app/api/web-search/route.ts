import { tavilySearch } from "@/lib/tavily"

export async function POST(req: Request) {
  let body: { query?: unknown }
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const query = typeof body.query === "string" ? body.query : ""
  const result = await tavilySearch(query)
  if ("error" in result) {
    return Response.json(result, { status: 400 })
  }
  return Response.json(result)
}
