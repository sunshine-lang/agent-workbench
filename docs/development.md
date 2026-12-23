# 开发指南

[回到首页](../README.md) · [工具与权限](permissions.md) · [添加工具](#添加工具)

如果只想换个角色，先改 [`app/api/chat/route.ts`](../app/api/chat/route.ts) 里传给 `streamText` 的 `system`。根目录的 [`AGENTS.md`](../AGENTS.md) 面向修改仓库代码的助手，工作台不会自动把它发送给模型。

## 跟着一次文件修改读代码

以[首页示例](../README.md#试着整理一份笔记)的第二条消息为例。用户想把 `notes/outline.md` 的标题改为「工作区使用须知」。如果模型调用 `edit_file`，可以按下面的顺序跟踪。

1. [输入框](../components/prompt-form.tsx)收集消息和附件。[聊天组件](../components/chat.tsx)把当前会话、模型、权限、计划模式和预算发给 `POST /api/chat`。
2. [聊天路由](../app/api/chat/route.ts)检查模型 ID 的格式，按[工具注册表](../tools/index.ts)选择可用工具，校验消息，把本轮引用的文本加入系统提示。开启计划模式时，模型拿不到 `edit_file`。
3. [上下文处理](../lib/context-budget.ts)按预算保留最近的消息，从更早的消息中摘取文本和工具信息作为摘要。路由调用 [模型客户端](../lib/siliconflow.ts)，开始流式生成。
4. 选择「请求批准」时，聊天路由通过 AI SDK 的 `toolApproval` 暂停文件操作。[审批卡片](../components/approval-card.tsx)展示本次改动，聊天组件用 `addToolApprovalResponse` 提交决定。拒绝的操作不会执行。
5. [`edit_file` 的实现](../tools/workspace.ts)接收相对路径和一组 `oldText`、`newText`。[文件模块](../lib/workspace-fs.ts)检查路径，按顺序替换文本，保存改动前的内容并写回文件。[差异计算](../lib/diff.ts)给出增删行。
6. [消息组件](../components/chat-message.tsx)识别 `tool-edit_file`。[文件变更行](../components/parts/file-change-row.tsx)显示文件名和增删行数。点击文件名后，[工作台](../components/workspace.tsx)打开[工作区面板](../components/workspace-panel.tsx)，通过[文件接口](../app/api/workspace/route.ts)读取内容和上一个版本。
7. [文件变更汇总](../lib/file-changes.ts)按路径收集这一轮成功的操作。撤销时，浏览器把路径和版本编号交给文件接口。[服务端记录](../lib/workspace-undo.ts)检查版本顺序和磁盘内容，整批检查通过后才开始还原。还原副本只保存在内存里，AI SDK 的 `toModelOutput` 会过滤版本编号，并在后续对话中标明已撤销的操作。

## 添加工具

第一次改模板，建议先做个小练习。现有的 [`github_repo`](../tools/github_repo.ts) 已经返回 `stars` 和 `forks`，但[结果卡片](../components/parts/github-repo-part.tsx)的摘要只显示星数。在 `ToolDescription` 里加上 `formatCount(output.forks)`，再让 Agent 查询 `shadcn-ui/chatbot-template`。卡片摘要应同时显示星数和分叉数，无需修改 GitHub 请求。

要新增一个独立工具，可以沿着这张卡片反查它的定义。

| 步骤 | 改动位置 | 留意什么 |
| --- | --- | --- |
| 1. 定义工具 | 参照 [`tools/github_repo.ts`](../tools/github_repo.ts) 新建 `tools/<name>.ts` | 用 `tool()` 声明用途、输入和输出。服务端能直接完成的操作提供 `execute`，需要等待用户回答的工具参考 [`ask_user`](../tools/ask_user.ts) |
| 2. 注册 | [`tools/index.ts`](../tools/index.ts) | 把工具加入 `baseTools`。对象的键就是模型看到的工具名。只有允许在计划模式下调用的工具才加入 `readOnlyTools` |
| 3. 展示 | [`components/parts/`](../components/parts/) 和 [`components/chat-message.tsx`](../components/chat-message.tsx) | 参照 `tool-github_repo`，在 `StepPart`、`isStepPart` 和 `renderStepPart` 三处接入 `tool-<name>`，处理等待、成功和错误状态 |
| 4. 验证 | [项目脚本](../package.json)和浏览器 | 运行 `pnpm typecheck`、`pnpm lint`。用正常输入和无效输入分别试一次，再开计划模式确认工具是否按预期可用 |

工具消息的类型从定义推断。客户端执行的工具用 `addToolOutput` 传回结果。服务端文件工具由 [AI SDK 审批流程](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-tool-usage)恢复执行，浏览器只提交决定。审批签名密钥在本地服务启动时生成，服务重启后旧审批会失效，需要重新发起请求。使用新工具的约定可以写进系统提示，读写范围和审批规则要在执行代码里检查。

## 内置工具

| 工具 | 用途 | 实现 |
| --- | --- | --- |
| `list_files`、`read_file` | 列出目录，读取文本 | [工作区工具](../tools/workspace.ts) |
| `write_file`、`edit_file`、`delete_file` | 新建或整份覆盖，精确替换，删除文件或目录。改已有文件优先用 `edit_file` | [工作区工具](../tools/workspace.ts) · [读写实现](../lib/workspace-fs.ts) |
| `run_command` | 浏览器处理审批和请求，服务端运行命令 | [命令策略](../lib/command-policy.ts) · [请求](../lib/workspace-command.ts) · [执行](../app/api/workspace/exec/route.ts) |
| `web_search` | 用 Tavily 搜索网页。需要批准时由浏览器在用户同意后发起请求 | [工具定义](../tools/web_search.ts) · [搜索接口](../app/api/web-search/route.ts) |
| `github_repo` | 查询公开 GitHub 仓库的简介、语言、星数等 | [仓库查询](../tools/github_repo.ts) |
| `ask_user` | 每道问题给三个选项，也接受自由输入。收到答案后继续对话 | [工具定义](../tools/ask_user.ts) · [问题卡片](../components/question-card.tsx) |

## 模型和上下文

- [会话存储](../lib/session-history.ts)用 `idb` 按会话读写 IndexedDB。首次迁移在事务提交后才清理旧的 `chat-sessions-v1`。保存时只写入有变化的会话，同时核对版本，防止旧标签页覆盖新记录。
- [备份导入](../lib/session-backup.ts)在浏览器里复用 AI SDK 消息校验和[工具参数、结果结构](../tools/tool-schemas.ts)。新工具需要在导入校验中注册结构，勿把服务端执行代码引入浏览器。
- 打开长对话时，[聊天组件](../components/chat.tsx)先显示最近 30 条消息，向上翻到顶部再补 30 条。浏览器仍保留完整历史。发送时，[服务端](../lib/context-budget.ts)按模型能接收的长度，从新到旧选出能放下的原文，较早的内容会压缩成摘要。
- [初始设置](../lib/settings.ts)的模型列表为空。用户在[模型设置](../components/settings-dialog.tsx)里添加模型后才能选择。服务端校验 ID 格式，可用性和工具调用能力取决于所选模型。
- [模型标识](../lib/provider-types.ts)保留硅基流动的原始 ID。其他厂商用 `厂商|模型ID` 区分同名模型。选中的模型、默认模型、用量记录和思考及上下文偏好均按这个标识关联。发送时分开传递厂商与原始模型 ID。服务端从[厂商配置](../lib/providers.ts)取得地址、密钥和思考参数模式。
- [模型客户端](../lib/siliconflow.ts)复用 AI SDK 的 OpenAI 与 OpenAI Compatible 适配器。硅基流动沿用四档思考预算。支持推理强度的 OpenAI 模型发送对应的推理参数，极高映射为高。自定义网关可选择参数格式，默认不传。
- [模型列表](../lib/provider-models.ts)识别 `context_length`、`context_window`、`contextWindow`、`max_model_len`，按厂商与地址缓存窗口数据。手填上限保存在当前浏览器，支持 4,096 到 10,000,000 token 的整数，K 和 M 分别按 1,000 和 1,000,000 换算。已知官方窗口时，服务端取其与手填上限中的较小值。
- 硅基流动的 `/v1/models` 提供可用模型 ID。[服务端](../lib/siliconflow-catalog.ts)另从[公开模型广场](https://cloud.siliconflow.cn/open/models?types=chat)读取每个型号的 `contextLen`，该请求不带密钥或对话内容。规格缓存 6 小时。若页面结构变化或网络不可用，先沿用最近的有效结果，再查[本地规格表](../lib/model-windows.ts)。没有明确规格的模型会标注“预估”。
- [模型菜单](../components/model-select.tsx)和[聊天路由](../app/api/chat/route.ts)按[同一规则](../lib/models.ts)生成和校验档位。选项按模型分别保存在浏览器中。百万级窗口沿用 300K、600K、1M 三档，1M 档的工作台预算为 1,000,000 token。用量圈按所选预算计算占比，模型实际容量与预算不同时另行显示。
- [用量圈](../components/context-meter.tsx)显示最近一次模型调用的用量。服务端用 AI SDK 的 `messageMetadata` 保存模型、当次上限和用量。一个回复调用多次模型时只取最后一步。输入已包含缓存命中的 token，输出已包含思考 token，两项都不会重复计入总量。厂商明确返回零命中时显示 0，未提供缓存统计时隐藏该行。旧记录缺少上限时标记为估算，未返回用量或换了模型时不显示百分比。
- [输入框](../components/prompt-form.tsx)允许一条消息引用最多 5 个工作区文件，另可上传最多 5 个本地附件。聊天路由对引用的文本和上传的文本分别处理，每份最多取 64,000 个 UTF-16 码元，按 JavaScript 字符串长度计。
- [生成配置](../app/api/chat/route.ts)设置 `isStepCount(8)`，并传入请求的中断信号。预算达到 32,000 token 时最多预留 16,384 token 用于输出，更小的档位最多预留一半。连接断开时会通知模型端停止生成。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `pnpm dev --hostname 127.0.0.1` | 启动开发服务器，只监听本机地址 |
| `pnpm typecheck` | 检查 TypeScript 类型 |
| `pnpm test` | 运行全部测试，包括[历史裁剪和摘要](../tests/context-budget.spec.ts)、[上下文用量](../tests/context-meter.spec.ts)、[文件审批与撤销](../tests/file-approvals.spec.ts)和[会话迁移及恢复](../tests/session-history.spec.ts) |
| `pnpm test:sessions` | 测试会话存储、备份恢复、草稿、附件、后台生成、代码排版和长对话滚动，无需模型密钥 |
| `pnpm lint` | 运行 ESLint |
| `pnpm build` | 生成生产构建 |

运行[会话测试](../tests/session-switching.spec.ts)前，先用 `pnpm exec playwright install chromium` 安装测试浏览器。也可以设置环境变量 `PLAYWRIGHT_CHANNEL=chrome` 使用本机 Chrome。测试会临时启动本地服务，请先停掉这个目录里正在运行的开发服务器。

本地对话需要先按[快速开始](../README.md#快速开始)配置密钥。测试文件工具时，请用临时样例，保留仓库自带的 `workspace/README.md`。
