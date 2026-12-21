"use client"

import { Streamdown } from "streamdown"

import { MarkdownPre } from "@/components/markdown-code"
import { type TextMessagePart } from "@/tools"

const components = { pre: MarkdownPre }
const remarkRehypeOptions = { allowDangerousHtml: false }

export function TextPart({
  part,
  streaming,
}: {
  part: TextMessagePart
  streaming: boolean
}) {
  return (
    <Streamdown
      className="typeset typeset-docs"
      components={components}
      remarkRehypeOptions={remarkRehypeOptions}
      controls={false}
      mode={streaming ? "streaming" : "static"}
      isAnimating={streaming}
    >
      {part.text}
    </Streamdown>
  )
}
