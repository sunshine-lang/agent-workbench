import { tool } from "ai"
import { toolSchemas } from "./tool-schemas"

export const githubRepo = tool({
  description:
    "Get public stats for a GitHub repository: stars, forks, open issues, language, and description.",
  ...toolSchemas.github_repo,
  execute: async ({ repo }, { abortSignal }) => {
    const timeout = AbortSignal.timeout(5000)
    const signal = abortSignal
      ? AbortSignal.any([abortSignal, timeout])
      : timeout

    try {
      const res = await fetch(`https://api.github.com/repos/${repo}`, {
        headers: { accept: "application/vnd.github+json" },
        signal,
      })
      if (!res.ok) {
        return { error: `Could not find repository ${repo}.` }
      }
      const data = await res.json()
      return {
        repo: String(data.full_name ?? repo),
        description: String(data.description ?? ""),
        stars: Number(data.stargazers_count ?? 0),
        forks: Number(data.forks_count ?? 0),
        openIssues: Number(data.open_issues_count ?? 0),
        language: String(data.language ?? "Unknown"),
        url: String(data.html_url ?? `https://github.com/${repo}`),
      }
    } catch {
      return { error: `Could not reach GitHub for ${repo}.` }
    }
  },
})
