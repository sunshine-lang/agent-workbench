import type { Metadata } from "next"

import { Workspace } from "@/components/workspace"

export const metadata: Metadata = {
  title: "Agent Workbench",
  description: "在本地工作台中选择模型、管理对话和工作区文件。",
}

export default function Page() {
  return <Workspace />
}
