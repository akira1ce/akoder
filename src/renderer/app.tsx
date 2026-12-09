import { FolderOpen } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import type { WorkbenchApi } from "../shared/workbench.ts"
import { Composer } from "./composer.tsx"
import { errorText } from "./error-text.ts"
import { KeySettings, type KeySettingsHandle } from "./key-settings.tsx"
import { TaskConversation } from "./task-conversation.tsx"
import { TaskSidebar } from "./task-sidebar.tsx"
import { WorkbenchHeader } from "./workbench-header.tsx"
import { useWorkbench, workbenchActions } from "./workbench-store.ts"

type Startup = { kind: "loading" | "ready" } | { kind: "error"; message: string }

export function App({ api }: { api?: WorkbenchApi }) {
  const [startup, setStartup] = useState<Startup>({ kind: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [taskId, setTaskId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const settings = useRef<KeySettingsHandle>(null)
  const model = useWorkbench((state) => state.model)
  const task = useWorkbench((state) => state.tasks.find((item) => item.id === taskId))
  const ready = Boolean(api && startup.kind === "ready")

  useEffect(() => {
    if (!api) return

    let mounted = true
    let unsubscribe: (() => void) | undefined
    async function load(bridge: WorkbenchApi) {
      try {
        unsubscribe = bridge.onTaskUpdate((view) => {
          if (mounted) workbenchActions.receiveTask(view)
        })
        const state = await bridge.getState()
        if (!mounted) return

        workbenchActions.load(state)
        setTaskId((current) => current ?? useWorkbench.getState().tasks[0]?.id ?? null)
        setStartup({ kind: "ready" })
      } catch (cause) {
        if (mounted) setStartup({ kind: "error", message: errorText(cause, "无法打开工作台。") })
      }
    }
    void load(api)
    return () => {
      mounted = false
      unsubscribe?.()
    }
  }, [api, attempt])

  async function createTask() {
    if (!api || !ready || creating) return

    setCreating(true)
    setCreateError(null)
    try {
      const view = await api.createTask()
      if (view) {
        workbenchActions.receiveTask(view)
        setTaskId(view.id)
      }
    } catch (cause) {
      setCreateError(errorText(cause, "无法创建任务。"))
    } finally {
      setCreating(false)
    }
  }

  function openSettings(trigger: HTMLButtonElement, fallback?: HTMLElement | null) {
    settings.current?.open(trigger, fallback)
  }

  return (
    <div className="grid h-dvh min-h-0 grid-rows-[auto_minmax(0,1fr)] sm:grid-cols-[184px_minmax(0,1fr)] sm:grid-rows-1 lg:grid-cols-[220px_minmax(0,1fr)]">
      <TaskSidebar taskId={taskId} canCreate={ready} creating={creating} selectTask={setTaskId} createTask={() => { void createTask() }} />
      <main className="flex min-h-0 min-w-0 flex-col">
        <WorkbenchHeader task={task} model={model} canOpenSettings={ready} openSettings={openSettings} />
        {createError && (
          <div className="shrink-0 px-4 pt-3 sm:px-7">
            <p role="alert" className="content-width rounded-xl border border-line bg-danger-soft p-3 text-sm text-danger wrap-anywhere">{createError}</p>
          </div>
        )}
        {api && taskId ? (
          <TaskConversation key={taskId} taskId={taskId} api={api} />
        ) : (
          <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-4 py-6">
            <div className="w-full max-w-96 text-center">
              {ready ? (
                <>
                  <h2 className="text-xl font-semibold tracking-tight">从本地工作区开始</h2>
                  <button type="button" disabled={creating} onClick={() => { void createTask() }} className="button button-secondary mt-4">
                    <FolderOpen size={15} />
                    {creating ? "正在选择…" : "选择工作区"}
                  </button>
                </>
              ) : !api ? (
                <p role="alert" className="text-sm leading-6 text-danger">无法连接到桌面进程。请在 Akoder 桌面应用中打开工作台。</p>
              ) : startup.kind === "error" ? (
                <>
                  <p role="alert" className="text-sm leading-6 text-danger wrap-anywhere">{startup.message}</p>
                  <button type="button" className="button button-secondary mt-4" onClick={() => { setStartup({ kind: "loading" }); setAttempt((current) => current + 1) }}>重试</button>
                </>
              ) : (
                <p role="status" className="text-sm text-muted">正在打开工作台…</p>
              )}
            </div>
          </div>
        )}
        <Composer api={api} taskId={taskId} configured={model?.configured ?? false} openSettings={openSettings} />
      </main>
      {api && <KeySettings api={api} model={model} ref={settings} />}
    </div>
  )
}
