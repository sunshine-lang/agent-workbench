import { tool } from "ai"
import { toolSchemas } from "./tool-schemas"

import { tavilySearch } from "@/lib/tavily"

const description =
  "Search the public web with Tavily and return up to 5 results (title, URL, and a short snippet). Use this for facts, news, or documentation you do not already know. Keep the query under 400 characters, like a search box query rather than a long prompt. In ask mode the user must approve before the search runs; if they reject it, do not retry the same query."

export const webSearchTool = tool({
  description,
  ...toolSchemas.web_search,
  execute: async ({ query }) => tavilySearch(query),
})

// No execute: ask mode pauses so the user can approve the search first.
export const webSearchApprovalTool = tool({
  description,
  ...toolSchemas.web_search,
})
