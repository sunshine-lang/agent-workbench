import { GlobeIcon } from "lucide-react"

import { type WebSearchToolPart } from "@/tools"
import { Tool, ToolOutput } from "@/components/ui/tool"

export function WebSearchPart({
  part,
  isStreaming,
}: {
  part: WebSearchToolPart
  isStreaming: boolean
}) {
  const query = part.input?.query
  const label = query ? `「${query}」` : "网页"
  const output = part.state === "output-available" ? part.output : null
  const failed =
    part.state === "output-error" || (output !== null && output && "error" in output)
  const errorText =
    part.state === "output-error"
      ? part.errorText
      : output && "error" in output
        ? output.error
        : ""
  const results = output && "results" in output ? output.results : null

  return (
    <Tool
      state={part.state}
      streaming={isStreaming}
      failed={failed}
      icon={<GlobeIcon />}
      runningTitle={`正在搜索 ${label}`}
      failedTitle={`搜索失败 ${label}`}
      title={
        results
          ? `已搜索 ${label}${results.length > 0 ? `，${results.length} 条结果` : "，没有结果"}`
          : `搜索 ${label}`
      }
    >
      {failed ? (
        <ToolOutput failed>{errorText}</ToolOutput>
      ) : results && results.length > 0 ? (
        <ul className="flex flex-col gap-0.5 text-xs">
          {results.map((item) => (
            <li key={item.url} className="min-w-0 truncate">
              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="hover:text-foreground underline-offset-2 hover:underline"
              >
                {item.title}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </Tool>
  )
}
