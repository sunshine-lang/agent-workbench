"use client"

import { Button } from "@/components/ui/button"

const suggestions = [
  {
    label: "查看工作区文件",
    prompt: "帮我查看一下当前工作区里有哪些文件，并读取 README.md 总结一下。",
  },
  {
    label: "做一个待办网页",
    prompt:
      "帮我在工作区创建一个美观的 todo.html 单页应用，支持添加、勾选和删除待办事项。",
  },
  {
    label: "写一份学习计划",
    prompt:
      "帮我在工作区的 notes/agent-plan.md 里写一份 7 天 AI Agent 入门学习计划，用表格和清单排版。",
  },
  {
    label: "写并运行脚本（体验审批）",
    prompt:
      "帮我在工作区创建一个 demo.js 打印 1 到 5 的平方，然后用 node 命令运行它看看输出。",
  },
]

export function Suggestions({
  onSelect,
}: {
  onSelect: (prompt: string) => void
}) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {suggestions.map((suggestion) => (
        <Button
          key={suggestion.label}
          variant="outline"
          size="sm"
          onClick={() => onSelect(suggestion.prompt)}
        >
          {suggestion.label}
        </Button>
      ))}
    </div>
  )
}
