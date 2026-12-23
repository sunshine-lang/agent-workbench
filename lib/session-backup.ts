import { isToolUIPart, validateUIMessages } from "ai"
import { z } from "zod"

import { parseSessions } from "@/lib/session-history"
import { type ChatUIMessage } from "@/tools"
import { askUser } from "@/tools/ask_user"
import { toolSchemas } from "@/tools/tool-schemas"

const metadataSchema = z.object({
  permissionMode: z.enum(["ask", "assist", "full"]).optional(),
  undoneIds: z.array(z.uuid()).optional(),
  reasoningDurations: z.record(z.string(), z.number()).optional(),
  usage: z
    .object({
      modelId: z.string().optional(),
      limit: z.number().int().positive().optional(),
      input: z.number(),
      cachedInput: z.number().int().nonnegative().nullish(),
      output: z.number(),
      reasoning: z.number(),
      total: z.number(),
    })
    .optional(),
})

// Validate the whole file before offering to merge any sessions. Reuse the
// chat route's schemas locally. Importing a file must never resume work.
export async function readBackup(json: string) {
  const sessions = parseSessions(json)
  if (!sessions.length) throw new Error("没有可恢复的会话")
  for (const s of sessions) {
    if (!s.messages.length) continue
    const messages = await validateUIMessages<ChatUIMessage>({
      messages: s.messages,
      tools: { ...toolSchemas, ask_user: askUser },
      metadataSchema: metadataSchema.optional(),
    })
    for (const message of messages) {
      if (message.role === "system") throw new Error("不支持导入系统消息")
      message.parts = message.parts.map((part) => {
        if (part.type === "file" && !part.url.startsWith("data:")) {
          throw new Error("附件需要包含在备份中")
        }
        if (
          isToolUIPart(part) &&
          !["output-available", "output-error", "output-denied"].includes(
            part.state
          )
        ) {
          return { type: "text", text: "（已跳过备份中未完成的操作）" }
        }
        return part
      })
    }
    s.messages = messages
  }
  return sessions
}
