"use client"

import * as React from "react"
import { AlertCircleIcon, LoaderCircleIcon, UploadIcon } from "lucide-react"
import {
  LEGACY_KEY,
  openSessionHistory,
  SessionConflict,
  type SessionHistory,
  type Session,
  type StoredSession,
} from "@/lib/session-history"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

export function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

// Never mount an empty, writable workspace while the real history is loading.
export function HistoryGate({
  children,
}: {
  children: (history: SessionHistory) => React.ReactNode
}) {
  const [history, setHistory] = React.useState<SessionHistory>()
  const [problem, setProblem] = React.useState<{ legacy: string | null }>()
  const [attempt, retry] = React.useReducer((n) => n + 1, 0)
  React.useEffect(() => {
    let cancelled = false
    let opened: SessionHistory | undefined
    openSessionHistory().then(
      (result) => {
        if (cancelled) return result.close()
        opened = result
        setHistory(result)
      },
      () => {
        if (cancelled) return
        let legacy = null
        try {
          legacy = localStorage.getItem(LEGACY_KEY)
        } catch {
          /* Browser storage is blocked. */
        }
        setProblem({ legacy })
      }
    )
    return () => {
      cancelled = true
      opened?.close()
    }
  }, [attempt])

  if (history) return children(history)
  return (
    <main className="grid h-svh place-items-center px-5">
      {problem ? (
        <Alert className="max-w-md">
          <AlertCircleIcon />
          <AlertTitle>暂时无法读取聊天记录</AlertTitle>
          <AlertDescription>
            原记录已保留。请确认浏览器允许本站保存数据，检查可用空间后重试。
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  setProblem(undefined)
                  retry()
                }}
              >
                重试读取
              </Button>
              {problem.legacy !== null && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadBlob(
                      "workbench-original.json",
                      problem.legacy!,
                      "application/json"
                    )
                  }
                >
                  下载原始记录
                </Button>
              )}
            </div>
          </AlertDescription>
        </Alert>
      ) : (
        <div
          role="status"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          <LoaderCircleIcon className="size-4 animate-spin" />
          正在读取聊天记录…
        </div>
      )}
    </main>
  )
}

export function useHistorySave(history: SessionHistory, sessions: Session[]) {
  const [attempt, retry] = React.useReducer((n) => n + 1, 0)
  const [problem, setProblem] = React.useState<string>()
  const [saved, setSaved] = React.useState<Session[]>()
  React.useEffect(() => {
    let current = true
    history.save(sessions).then(
      () => {
        if (!current) return
        setSaved(sessions)
        setProblem(undefined)
      },
      (error) => {
        if (!current) return
        setProblem(
          error instanceof SessionConflict
            ? "其他标签页改过这段对话。请先备份本页，刷新后再导入备份。"
            : "请先下载备份，再检查浏览器存储空间和权限。刷新或关闭页面可能丢失最新内容。"
        )
      }
    )
    return () => {
      current = false
    }
  }, [attempt, history, sessions])

  React.useEffect(() => {
    if (saved === sessions && !problem) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [problem, saved, sessions])

  return { problem, retry, saving: saved !== sessions }
}

export function HistoryWarning({
  problem,
  onRetry,
  onBackup,
}: {
  problem: string
  onRetry: () => void
  onBackup: () => void
}) {
  return (
    <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
      <AlertCircleIcon />
      <AlertTitle>最新聊天记录未保存</AlertTitle>
      <AlertDescription>
        {problem}
        <div className="mt-2 flex gap-2 text-foreground">
          <Button variant="outline" size="sm" onClick={onRetry}>
            重试保存
          </Button>
          <Button size="sm" onClick={onBackup}>
            下载备份
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}

type RestoreState =
  | { kind: "reading" }
  | { kind: "preview"; sessions: StoredSession[] }
  | { kind: "error" | "done"; message: string }

export function RestoreBackup({
  onRestore,
  saveStatus,
}: {
  saveStatus: "saved" | "saving" | "error"
  onRestore: (backup: StoredSession[]) => number
}) {
  const input = React.useRef<HTMLInputElement>(null)
  const [state, setState] = React.useState<RestoreState>()
  async function chooseFile(file: File) {
    setState({ kind: "reading" })
    try {
      const { readBackup } = await import("@/lib/session-backup")
      const sessions = await readBackup(await file.text())
      setState({ kind: "preview", sessions })
    } catch {
      setState({
        kind: "error",
        message:
          "无法读取备份。请选择工作台导出的完整 JSON 文件，现有会话未改动。",
      })
    }
  }
  function confirm(sessions: StoredSession[]) {
    const count = onRestore(sessions)
    const skipped = sessions.length - count
    setState({
      kind: "done",
      message:
        count === 0
          ? "会话已全部存在，没有重复导入。"
          : `已恢复 ${count} 个会话${skipped ? "，跳过 " + skipped + " 个重复会话" : ""}。`,
    })
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        aria-label="选择会话备份文件"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ""
          if (file) void chooseFile(file)
        }}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => input.current?.click()}
        disabled={state?.kind === "reading"}
      >
        {state?.kind === "reading" ? (
          <LoaderCircleIcon className="animate-spin" />
        ) : (
          <UploadIcon data-icon="inline-start" />
        )}
        从备份恢复
      </Button>
      {state?.kind === "preview" && (
        <div className="w-full rounded-xl border bg-muted/50 p-3 text-xs">
          <p className="font-medium">备份里有 {state.sessions.length} 个会话</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">
            相同会话会跳过，同一会话的不同版本会另存副本。未完成的操作不会自动执行。
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={() => confirm(state.sessions)}>
              确认恢复
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setState(undefined)}
            >
              取消
            </Button>
          </div>
        </div>
      )}
      {state?.kind === "error" && (
        <p className="w-full text-xs text-destructive" role="alert">
          {state.message}
        </p>
      )}
      {state?.kind === "done" && saveStatus === "saved" && (
        <p className="w-full text-xs text-muted-foreground" role="status">
          {state.message}
        </p>
      )}
    </>
  )
}
