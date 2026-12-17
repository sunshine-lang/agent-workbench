import { tool } from "ai"
import { z } from "zod"

import { tavilySearch } from "@/lib/tavily"

const description =
  "Search the public web with Tavily and return up to 5 results (title, URL, and a short snippet). Use this for facts, news, or documentation you do not already know. Keep the query under 400 characters, like a search box query rather than a long prompt. In ask mode the user must approve before the search runs; if they reject it, do not retry the same query."

const inputSchema = z.object({
  query: z.string().min(1).describe("Short web search query."),
})

const outputSchema = z.union([
  z.object({ error: z.string() }),
  z.object({
    query: z.string(),
    results: z.array(
      z.object({
        title: z.string(),
        url: z.string(),
        content: z.string(),
      })
    ),
  }),
])

export const webSearchTool = tool({
  description,
  inputSchema,
  outputSchema,
  execute: async ({ query }) => tavilySearch(query),
})

// No execute: ask mode pauses so the user can approve the search first.
export const webSearchApprovalTool = tool({
  description,
  inputSchema,
  outputSchema,
})
