import { FolderGit2Icon } from "lucide-react"

import { type GithubRepoToolPart } from "@/tools"
import { Tool, ToolDescription, ToolOutput } from "@/components/ui/tool"

const formatCount = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
}).format

export function GithubRepoPart({
  part,
  isStreaming,
}: {
  part: GithubRepoToolPart
  isStreaming: boolean
}) {
  const repo = part.input?.repo ?? "仓库"
  const output = part.state === "output-available" ? part.output : null
  const failed =
    part.state === "output-error" || (output !== null && "error" in output)
  const errorText =
    part.state === "output-error"
      ? part.errorText
      : output && "error" in output
        ? output.error
        : ""

  return (
    <Tool
      state={part.state}
      streaming={isStreaming}
      failed={failed}
      icon={<FolderGit2Icon />}
      runningTitle={`正在查看 ${repo}`}
      failedTitle={`查看失败 ${repo}`}
      title={output && !("error" in output) ? `已查看 ${repo}` : `查看 ${repo}`}
      description={
        output && !("error" in output) ? (
          <ToolDescription>{formatCount(output.stars)} stars</ToolDescription>
        ) : undefined
      }
    >
      {failed ? (
        <ToolOutput failed>{errorText}</ToolOutput>
      ) : output && !("error" in output) ? (
        <ToolOutput>{JSON.stringify(output, null, 2)}</ToolOutput>
      ) : null}
    </Tool>
  )
}
