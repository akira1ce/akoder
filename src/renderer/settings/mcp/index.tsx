import { Eye, FolderOpen, Plus, RefreshCw } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import type { McpView, WorkbenchApi } from "../../../shared/workbench.ts"
import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog"
import { Button } from "../../components/button.tsx"
import { CopyButton } from "../../components/copy-button.tsx"
import { errorText } from "../../error-text.ts"
import { McpAddDialog } from "./add-dialog.tsx"

export function McpSettingsPage({ api }: { api: WorkbenchApi }) {
  const [view, setView] = useState<McpView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [viewing, setViewing] = useState(false)

  const load = useCallback(async () => {
    try {
      setView(await api.getMcp())
      setError(null)
    } catch (cause) {
      setError(errorText(cause, "无法读取 MCP 配置。"))
    }
  }, [api])

  useEffect(() => { void load() }, [load])

  return (
    <section aria-labelledby="settings-mcp" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="settings-mcp" className="text-lg font-semibold tracking-tight">MCP 服务器</h2>
        {view && <span className="text-xs text-muted tabular-nums">{view.servers.length} 个</span>}
      </div>
      <p className="mt-1 text-[13px] leading-5 text-muted">
        把服务器配置里的 <code>mcpServers</code> 片段粘进来即可合并，工具会以 <code>mcp__服务器名__工具名</code> 出现在会话里。
        同名服务器不会被覆盖，文件本身从这里打开。
      </p>
      {view && <code className="mt-1 block truncate text-xs text-muted" title={view.path}>{view.path}</code>}

      {error && <p role="alert" className="mt-5 text-sm text-danger wrap-anywhere">{error}</p>}
      {!view && !error && <p role="status" className="mt-5 text-sm text-muted">正在读取 MCP 配置…</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" icon={<Plus className="text-muted" />} onClick={() => setAdding(true)}>新增</Button>
        <Button variant="ghost" size="sm" icon={<Eye className="text-muted" />} disabled={!view} onClick={() => setViewing(true)}>
          查看配置
        </Button>
        <Button variant="ghost" size="sm" aria-label="刷新" title="刷新" disabled={!view} onClick={() => void load()}>
          <RefreshCw className="text-muted" />
        </Button>
      </div>

      {view?.errors.length ? (
        <ul aria-label="配置问题" className="mt-4 space-y-1 rounded-lg border border-line bg-danger-soft p-3 text-xs text-danger">
          {view.errors.map((problem) => <li key={problem} className="wrap-anywhere">{problem}</li>)}
        </ul>
      ) : null}

      {view && view.servers.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {view.servers.map((server) => (
            <li key={server.name} className="rounded-xl border border-line px-3 py-2.5">
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate text-[13px] font-medium">{server.name}</code>
                <span className="shrink-0 rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] text-muted">{server.kind}</span>
                {server.exposure !== "direct" && (
                  <span className="shrink-0 text-[11px] text-muted">{server.exposure}</span>
                )}
                {!server.enabled && <span className="shrink-0 text-[11px] text-muted">已停用</span>}
                <CopyButton text={server.target} label="复制命令" className="shrink-0 text-muted" />
              </div>
              <code className="mt-1 block truncate text-[11px] text-muted" title={server.target}>{server.target}</code>
              {server.description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{server.description}</p>}
            </li>
          ))}
        </ul>
      )}

      {view && view.servers.length === 0 && (
        <p role="status" className="mt-4 text-sm text-muted">还没有 MCP 服务器。</p>
      )}

      <Dialog.Root open={viewing} onOpenChange={setViewing}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-20 bg-overlay" />
          <Dialog.Content
            aria-modal="true"
            className="fixed inset-0 z-30 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[560px] flex-col rounded-xl border border-line bg-canvas p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-2">
              <Dialog.Title className="text-base font-semibold">mcp.json</Dialog.Title>
              <CopyButton text={view?.text ?? ""} label="复制配置" className="text-muted" />
            </div>
            <Dialog.Description className="mt-1 text-[13px] leading-5 text-muted">
              只读；需要改的话在这个文件里改，回来点刷新。
            </Dialog.Description>
            <pre className="mt-3 min-h-0 flex-1 overflow-auto rounded-lg border border-line bg-canvas p-3 font-mono text-[12px] leading-5">
              {view?.text || "（还没有配置文件）"}
            </pre>
            <div className="mt-4 flex items-center justify-end gap-2">
              <Button variant="outline" disabled={!view} onClick={() => { void api.revealMcp() }}>打开文件夹</Button>
              <Button onClick={() => setViewing(false)}>关闭</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <McpAddDialog
        api={api}
        open={adding}
        onOpenChange={setAdding}
        onMerged={(next) => {
          setView(next)
          setError(null)
        }}
      />
    </section>
  )
}
