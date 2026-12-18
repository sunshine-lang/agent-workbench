# Agent Workbench

一个跑在本机的 Agent 工作台模板。左边是对话，右边是 `workspace/` 文件夹。模型可以读改这里的文件、搜索网页，也可以在这个目录里跑命令。

下次做新的 Agent，从这里接着改：流式对话、工具调用、文件边界和上下文裁剪已经接好。你要加的是自己的工具和提示词。

界面是中文的。对话走 [SiliconFlow](https://siliconflow.cn) 的 OpenAI 兼容接口，网页搜索走 [Tavily](https://tavily.com)。项目从 [shadcn/chatbot-template](https://github.com/shadcn-ui/chatbot-template) 继续开发，对话流和工具卡片沿用那套结构。

## 界面

左边是会话列表和当前对话，右边可以打开工作区里的文件。模型、连接状态和权限在设置里。

![当前对话，侧边栏里每段会话各自独立](docs/images/chat.png)

![打开工作区后，可以直接看对话里提到的文件](docs/images/workspace.png)

![在设置里添加模型，密钥留在服务端](docs/images/settings.png)

## 打开之后

- 侧边栏按时间列出对话，可以置顶、改名、搜索。每段对话只保存自己的消息，存在这台浏览器的 localStorage 里。
- 输入框里选模型、思考档位和上下文预算，也可以附上工作区文件，或从本机上传文本和图片。
- 回复按片段渲染：正文、推理过程、工具调用、网页来源，以及模型向你提的问题。
- 右侧是工作区文件树。改过的文件能看 diff，点一个文件就能把它附到下一条消息。
- 设置里管理模型、权限、主题，也可以把对话导出成 JSON 或 Markdown。

## 一次回复怎么发生

1. 浏览器把当前对话、模型、思考档位、上下文预算和权限模式发给 `POST /api/chat`。
2. 服务端检查模型 id 的形状，再按权限组装工具。计划模式只留下列目录、读文件、查公开仓库、向你提问和网页搜索。
3. 这条消息附上的文件被读进系统提示。工作区文件和上传文本各最多 5 个，单个内容截到 64KB。
4. 历史按预算裁剪。最近的消息保持原文，更早的轮次压成一段摘要。
5. 模型最多连续调用 8 步工具，单次输出上限 16384 token。浏览器断开时，生成会中止。
6. 文件工具经过 `lib/workspace-fs.ts`，命令经过 `lib/command-policy.ts`，通过之后才真正执行。
7. 流回到浏览器。`components/chat-message.tsx` 按片段类型渲染，工作区面板随之刷新。

## 边界

改这个模板之前，先知道这四条边界写在哪里。

**文件。** 工具收到的路径都相对于 `workspace/`。`resolveSafePath` 会拒绝跳出这个目录。单个文件的读写上限是 512KB。文件树不列出 `node_modules`、`.git` 和 `.DS_Store`。

**命令。** `run_command` 的工作目录是 `workspace/`，超时 15 秒，标准输出和标准错误各截到 12000 个字符。命令策略看的是命令文本：离开工作区、提升权限，以及把下载的脚本直接交给 shell 执行，都会停下来等你批准。「请求批准」模式下，联网命令也会先问你。「完全访问」不再为联网停下来。无论哪一档，文件工具都不能写到 `workspace/` 外面。

**对话。** 一段聊天看不到另一段的记录。需要留下来的结论，写进 `workspace/` 里的文件。别的对话要读那个文件，才会知道这件事。

**提示词。** 工作台自己的系统提示写在 `app/api/chat/route.ts`。仓库根目录的 `AGENTS.md` 是给修改这份代码的编码 Agent 看的，不会自动进入工作台对话。

## 自带的工具

| 工具 | 做什么 |
| --- | --- |
| `list_files` | 列出工作区里的文件和目录 |
| `read_file` | 读取一个文本文件 |
| `edit_file` | 按搜索替换修改已有文件。改现有文件时优先用它 |
| `write_file` | 新建文件，或整份覆盖一个小文件 |
| `delete_file` | 删除工作区里的文件 |
| `run_command` | 在 `workspace/` 里执行 shell 命令 |
| `web_search` | 用 Tavily 搜索公开网页 |
| `github_repo` | 查询一个公开 GitHub 仓库的简介、星数、语言 |
| `ask_user` | 向你提一个或多个问题，每题三个选项，也可以自己输入 |

`ask_user` 没有服务端 `execute`。问题渲染在界面上，你回答之后，这段对话才继续。

## 权限

整台工作台共用一套权限，不按对话分开。

| 模式 | 行为 |
| --- | --- |
| 请求批准 | 工作区内的读、改、删直接执行。网页搜索，以及任何联网或指向工作区外的命令，先等你点头 |
| 帮我批准 | 日常编辑和普通命令直接执行，包括常规的联网。离开工作区、提权、下载后执行脚本时才询问 |
| 完全访问 | 联网命令不再询问。文件工具仍然只在工作区内 |

计划模式是另一把开关。打开之后，模型可以读文件、搜索、向你提问，不能写文件、删文件或跑命令。它会先给出步骤，等你关掉计划模式再动手。

你拒绝一次操作之后，系统提示要求模型不要原样重试。

## 本地运行

需要 Node.js 和 pnpm。

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

在 `.env.local` 里填上密钥：

| 变量 | 作用 |
| --- | --- |
| `SILICONFLOW_API_KEY` | 对话和拉取模型列表。不填就发不出消息 |
| `TAVILY_API_KEY` | `web_search`。不填时搜索会失败，聊天和文件工具仍可用 |

然后打开设置，在「模型与 API」里添加一个 SiliconFlow 的模型 id，例如 `Qwen/Qwen3-8B`。服务端只校验 id 的形状，不内置模型名单。思考档位分低、中、高、极高，对应的思考预算是 2048、4096、8192、16384 token。上下文预算可选 300K、600K 或 1M，实际发送量不会超过该模型的上下文窗口。这里的 token 数是按字符估算的，中文大约一字一 token，用来裁剪历史，不是供应商账单上的精确用量。

`.env.local` 已在 `.gitignore` 里。`workspace/` 里除了 `README.md`，其余文件也只留在本机。

常用脚本：

```bash
pnpm dev        # 开发
pnpm typecheck  # 类型检查
pnpm lint       # ESLint
pnpm build      # 生产构建
```

## 加一个工具

工具名就是文件名。模型、类型和界面用的是同一个名字。

1. 新建 `tools/<name>.ts`，导出一个 `tool()`。写清 `description`、`inputSchema`，以及服务端执行时的 `execute`。需要人在界面里回答的工具不要写 `execute`，像现成的 `ask_user`。
2. 在 `tools/index.ts` 的 `baseTools` 里注册。会改文件或跑命令的工具不要放进 `readOnlyTools`，否则计划模式也能调用它。
3. 在 `components/parts/` 里写这个工具的展示，并在 `components/chat-message.tsx` 增加 `case "tool-<name>"`。

消息类型由工具定义推断。改了入参或返回值的字段，对应组件会在 `pnpm typecheck` 里报错，而不是运行时变成 `undefined`。

系统提示在 `app/api/chat/route.ts`。如果新工具有使用约定，例如「改文件优先用某个工具」，写在那里，模型每一轮都能看到。

## 代码地图

| 路径 | 内容 |
| --- | --- |
| `app/api/chat/route.ts` | 系统提示、附件注入、历史裁剪、流式响应 |
| `lib/context-budget.ts` | 按预算丢掉更早的轮次，并生成摘要 |
| `lib/models.ts` | 上下文窗口、思考档位、模型 id 校验 |
| `lib/siliconflow.ts` | SiliconFlow 客户端，以及思考预算 |
| `lib/permissions.ts` | 三种权限和计划模式写进提示词的那一段 |
| `lib/command-policy.ts` | 哪些命令必须停下来问人 |
| `lib/workspace-fs.ts` | 工作区路径检查和文件读写 |
| `lib/workspace-command.ts` | 浏览器侧发起命令执行 |
| `app/api/workspace/exec/route.ts` | 真正执行命令的地方 |
| `tools/` | 一个文件一个工具 |
| `components/chat.tsx` | 对话状态，以及发给 `/api/chat` 的请求 |
| `components/chat-message.tsx` | 按片段类型选择渲染组件 |
| `components/workspace.tsx` | 会话列表和工作区并排布局 |
| `components/workspace-panel.tsx` | 文件树、预览和 diff |
| `components/prompt-form.tsx` | 输入框、附件、模型和权限 |

## 放到公网之前

`/api/chat` 和 `/api/workspace/exec` 都没有登录。谁能打开这个页面，谁就能花你的 SiliconFlow 额度，并在服务器上、以 `workspace/` 为工作目录执行命令。本机自己用是合适的。

放到别人也能访问的地址之前，至少加上身份验证，并限制请求频率和花费。单次请求已经限制了模型 id、输出长度和工具步数，也会在连接断开时停掉生成。这些限制管的是一次请求，不管一整天的用量。

## 许可证

[MIT](LICENSE)。版权归属 shadcn。本仓库在 [shadcn/chatbot-template](https://github.com/shadcn-ui/chatbot-template) 的基础上继续开发。
