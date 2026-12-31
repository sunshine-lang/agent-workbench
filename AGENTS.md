<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## 改这个工作台时

这是一个本地 Agent 模板：一个 `workspace/` 沙箱，多段互不共享记录的对话。

- 新工具写在 `tools/<name>.ts`，文件名就是模型看到的工具名。在 `tools/index.ts` 注册，再在 `components/parts/` 做展示，并在 `components/chat-message.tsx` 里按 `tool-<name>` 分支。
- 文件工具只能碰 `workspace/`。路径检查在 `lib/workspace-fs.ts`，危险命令在 `lib/command-policy.ts`。不要靠提示词代替这两处。
- 系统提示、附件注入和历史裁剪在 `app/api/chat/route.ts` 与 `lib/context-budget.ts`。
- 不要提交 `.env.local`。`workspace/` 里除 `README.md` 以外都是本地测试文件，不要加进 git。

## Agent skills

### Issue tracker

Issues and specs live as GitHub Issues on `sunshine-lang/agent-workbench`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles use the same label strings: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.
