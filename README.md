# Agent Workbench

本地 Agent 工作台模板。一次只有一个 `workspace/`，每段对话保留自己的记录，文件是它们共享的上下文。

基于 [shadcn-ui/chatbot-template](https://github.com/shadcn-ui/chatbot-template)，许可证 MIT。

## 已经定了什么

- 项目就是 `workspace/`。`list_files`、`read_file`、`edit_file`、`write_file`、`delete_file` 出不了这个目录。
- 对话存在浏览器的 localStorage 里。换一段对话，模型只看到那段自己的消息。
- 系统提示词是固定的一段，不会自动读取 `AGENTS.md` 或项目指令。
- 用户附上的工作区文件和上传的文本，只在当轮写进提示词。各最多 5 个，每个截到 64KB。
- 更早的轮次按上下文预算压成摘要，最近几轮保留原文。
- 越界和危险命令由代码拦住。整台工作台共用一套权限：请求批准、帮我批准、完全访问。计划模式只保留读取、网页搜索和向用户提问。

还没有多个项目、项目级指令、跨对话记忆，也没有并行 agent。

## 本地运行

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

在 `.env.local` 里填上密钥，然后在设置里添加一个 SiliconFlow 模型 id（例如 `Qwen/Qwen3-8B`）。服务端只检查 id 的形状，模型列表不写死在代码里。

| 变量 | 作用 |
| --- | --- |
| `SILICONFLOW_API_KEY` | 对话和模型列表。不填则发不了消息。 |
| `TAVILY_API_KEY` | `web_search`。不填则搜索工具会失败，其余功能仍可用。 |

`.env.local` 已被忽略，不要提交。

## 下次改哪里

| 要做的事 | 位置 |
| --- | --- |
| 加一个工具 | `tools/<name>.ts`，再注册到 `tools/index.ts` |
| 工具在对话里怎么显示 | `components/parts/`，以及 `components/chat-message.tsx` 里的 `tool-<name>` 分支 |
| 系统提示、附件、历史裁剪 | `app/api/chat/route.ts`、`lib/context-budget.ts` |
| 权限和计划模式 | `lib/permissions.ts`、`lib/command-policy.ts` |
| 工作区读写边界 | `lib/workspace-fs.ts` |
| 跑命令 | `lib/workspace-command.ts`、`app/api/workspace/exec/route.ts` |
| 模型与思考档位 | `lib/models.ts`、`lib/siliconflow.ts` |

加工具时，文件名就是模型看到的名字。`execute` 放在服务端跑；需要用户在界面里回答的工具（像 `ask_user`）不要写 `execute`。消息类型从工具定义推断，改了字段名，对应的展示组件会在类型检查里报错。

计划模式走 `tools/index.ts` 里的 `readOnlyTools`。新的写操作要加进 `baseTools`，不要加进只读那一组。

## 沙箱里的文件

`workspace/` 是测试和日常产出的地方。除了 `README.md`，这个目录被 git 忽略。克隆下来之后，Agent 新建的文件只留在本机。

## 对外暴露之前

`/api/chat` 没有登录。每一次请求都会计入 SiliconFlow 的用量，搜索再计入 Tavily。本机自用可以直接跑。放到公网之前要加上鉴权和额度限制。单次请求已经限制了模型 id、输出长度和工具步数，并会在浏览器断开时中止生成。

## License

MIT，见 [LICENSE](LICENSE)。版权归属 shadcn。
