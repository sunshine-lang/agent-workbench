# Agent Workbench

一个在本机运行的中文 Agent 工作台模板。左边和 Agent 对话，右边打开它写的文件，逐行看改动。

工作台用 Next.js 和 AI SDK 搭建，支持流式对话、网页搜索和命令执行。要做自己的 Agent，可以从修改系统提示或添加工具开始。

[快速开始](#快速开始) · [试着整理一份笔记](#试着整理一份笔记) · [工具与权限](docs/permissions.md) · [添加工具](docs/development.md#添加工具)

![左侧是会话列表，中间是 Agent 整理出的提纲，右侧打开了工作区里的 notes/outline.md](docs/images/workspace.png)

## 快速开始

准备好 Git、Node.js（推荐 24）、pnpm 和一个可用的对话模型。支持硅基流动、OpenAI、OpenRouter、DeepSeek 和自定义 OpenAI 兼容网关。对话、引用的文件和工具结果可能会发送给你选择的服务。

> [!WARNING]
> 仅供可信的本机环境使用。聊天、文件和命令接口没有登录验证。命令以 `workspace/` 为起始目录，仍可能影响本机其他文件。请勿把服务直接开放到局域网或公网。

### 1. 安装依赖

```sh
git clone https://github.com/sunshine-lang/agent-workbench.git
cd agent-workbench
pnpm install
```

### 2. 配置模型服务

任选一家已支持的服务：硅基流动、OpenAI、OpenRouter、DeepSeek，或自定义 OpenAI 兼容网关。可以直接启动工作台，在「设置 → 模型与 API」中选择厂商，填写 API Key 并保存。页面保存的密钥以明文写入本机服务端的 `.agent-workbench/providers.local.json`，请保护好这个文件。

也可以参考 [`.env.example`](.env.example) 在项目根目录的 `.env.local` 配置所用厂商的密钥。已有配置可以继续使用。下面以硅基流动为例，其他厂商换成对应的密钥名即可。

```dotenv
SILICONFLOW_API_KEY=替换成你的密钥
```

只有网页搜索需要 [Tavily](https://tavily.com/) 的密钥。第一次对话不需要它。`.env.local` 和 `.agent-workbench/` 已加入 [Git 忽略规则](.gitignore)。[查看配置优先级和使用范围](docs/permissions.md#厂商配置)。

### 3. 启动、添加模型并完成第一次对话

```sh
pnpm dev --hostname 127.0.0.1
```

打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。如果端口已被占用，以终端显示的地址为准。

还没有添加模型时，空状态和输入框都会提示去「设置 → 模型与 API」，发送按钮不可用。点示例按钮也会打开同一设置页。点左下角齿轮，进入「模型与 API」。选择厂商并保存配置，点「测试连接」和「拉取模型列表」。找到能回复文字的对话模型，点「添加」。网关未提供模型列表时，可手动填写模型 ID。自定义网关填写基础地址，例如 `http://127.0.0.1:11434/v1`，无需加上 `/chat/completions`。

回到输入框，发送：

> 用一句话介绍你自己。

看到文字回复，第一次对话就完成了。

<details>
<summary>查看模型设置截图</summary>

![选择模型厂商、测试连接并添加模型的示例](docs/images/settings.png)

</details>

## 试着整理一份笔记

仓库自带一份[工作区说明](workspace/README.md)。打开新会话，确认计划模式已关闭，发送下面这句话。

> 读取工作区里的 `README.md`，把内容整理成两条要点，写入 `notes/outline.md`。第一行写 `# 提纲`。如果目标文件已经存在，请停下来，不要覆盖。

点回复里的「已新建 notes/outline.md」，在右侧查看文件。看到标题和两条要点后，再发一条消息。

> 把 `notes/outline.md` 的标题从 `# 提纲` 改成 `# 工作区使用须知`，保留正文。

展开回复里「已编辑」旁边的箭头，或点右侧工作区顶部的「+」→「变更」。如果只改了标题，你会看到这样的差异。

```diff
-# 提纲
+# 工作区使用须知
```

## 日常使用

- 想先看方案，在输入框的「+」菜单里打开**计划模式**。此时 Agent 能读文件、搜索和提问，不能改文件或运行命令。关掉后再让它执行。
- 输入 `@` 引用工作区文件，也可以上传文本或图片。在输入框右下角切换模型或调整思考档位。点模型旁的小圆圈，查看上次调用用了多少上下文。模型菜单显示工作台当前采用的上限。
- 点已添加模型下方的铅笔可自定义上下文上限。支持精确 token 数、`128K` 或 `1M`，已知厂商上限时不能超出。点「恢复自动」可重新采用自动规格。回到输入框，点击右下角的模型名切换模型或选择本次使用的上下文档位。
- [侧边栏](docs/images/chat.png)可以搜索、置顶和重命名会话。每段对话的历史单独保存在当前浏览器中，所有会话共用一个 `workspace/`。换个会话继续工作时，可以让 Agent 读取上次写下的笔记。
- 换浏览器、换端口或清理网站数据前，到「设置 → 外观与数据」点「备份全部会话 (JSON)」。在新页面选择「从备份恢复」，确认数量后导入。现有会话会保留。
- 需要逐次确认文件变更时，在输入框左下角选择「请求批准」。可以先看写入内容或修改前后的文字，再允许或拒绝。默认的「帮我批准」会直接改写、删除工作区文件。详见[工具与权限](docs/permissions.md)。
- AI 改完文件后，点文件旁的箭头查看改动。点「撤销」还原一个文件，点「全部撤销」还原这一轮的多个文件。重启服务前请先核对需要保留的内容，详见[撤销文件改动](docs/permissions.md#撤销文件改动)。

## 改成自己的 Agent

| 想改什么 | 从这里开始 |
| --- | --- |
| Agent 的角色、回复方式和工具使用约定 | [聊天路由里的系统提示](app/api/chat/route.ts) |
| 新增工具，显示调用过程和结果 | [添加工具](docs/development.md#添加工具) · [注册表](tools/index.ts) · [消息组件](components/chat-message.tsx) |
| 文件读写和命令审批 | [文件操作](lib/workspace-fs.ts) · [命令策略](lib/command-policy.ts) |
| 模型接入和长对话裁剪 | [厂商配置](lib/providers.ts) · [模型客户端](lib/siliconflow.ts) · [上下文预算](lib/context-budget.ts) |

[开发指南](docs/development.md) 以一次文件修改为例，说明请求怎样从输入框走到文件，再把结果显示在对话里。使用中遇到问题可以[提交 Issue](https://github.com/sunshine-lang/agent-workbench/issues)，请先移除密钥和私人文件内容。

## 来源与许可

基于 [shadcn-ui/chatbot-template](https://github.com/shadcn-ui/chatbot-template) 开发，沿用上游的对话流和工具卡片。采用 [MIT 许可](LICENSE)，保留 shadcn 的版权声明。
