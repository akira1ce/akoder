import { FolderPlus, Plus } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import type { WorkbenchApi } from "../shared/workbench.ts"
import { Composer } from "./composer.tsx"
import { errorText } from "./error-text.ts"
import { KeySettings, type KeySettingsHandle } from "./key-settings.tsx"
import { TaskConversation } from "./task-conversation.tsx"
import { WorkbenchHeader } from "./workbench-header.tsx"
import { useWorkbench, workbenchActions } from "./workbench-store.ts"
import { WorkspaceSidebar, type WorkspaceSidebarHandle } from "./workspace-sidebar.tsx"

type Startup = { kind: "loading" | "ready" } | { kind: "error"; message: string }
type Selection = { kind: "session"; id: string } | { kind: "workspace"; path: string }

export function App({ api }: { api?: WorkbenchApi }) {
  const [startup, setStartup] = useState<Startup>({ kind: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [pending, setPending] = useState<"workspace" | "session" | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const settings = useRef<KeySettingsHandle>(null)
  const sidebar = useRef<WorkspaceSidebarHandle>(null)
  const taskId = selection?.kind === "session" ? selection.id : null
  const model = useWorkbench((state) => state.model)
  const task = useWorkbench((state) => state.tasks.find((item) => item.id === taskId))
  const workspacePath = selection?.kind === "workspace" ? selection.path : task?.workspace
  const workspace = useWorkbench((state) => state.workspaces.find((item) => item.path === workspacePath))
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
        const { tasks, workspaces } = useWorkbench.getState()
        const initial: Selection | null = tasks[0] ? { kind: "session", id: tasks[0].id }
          : workspaces[0] ? { kind: "workspace", path: workspaces[0].path } : null
        setSelection((current) => current ?? initial)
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

  async function addWorkspace() {
    if (!api || !ready || pending) return

    setPending("workspace")
    setCreateError(null)
    try {
      const added = await api.addWorkspace()
      if (!added) return
      workbenchActions.receiveWorkspace(added)
      const session = useWorkbench.getState().tasks.find((item) => item.workspace === added.path)
      setSelection(session ? { kind: "session", id: session.id } : { kind: "workspace", path: added.path })
      sidebar.current?.reveal(added.path)
    } catch (cause) {
      setCreateError(errorText(cause, "无法添加工作区。"))
    } finally {
      setPending(null)
    }
  }

  async function createTask(path: string) {
    if (!api || !ready || pending) return

    setPending("session")
    setCreateError(null)
    try {
      const view = await api.createTask(path)
      workbenchActions.receiveTask(view)
      setSelection({ kind: "session", id: view.id })
      sidebar.current?.reveal(path)
    } catch (cause) {
      setCreateError(errorText(cause, "无法新建会话。"))
    } finally {
      setPending(null)
    }
  }

  function openSettings(trigger: HTMLButtonElement, fallback?: HTMLElement | null) {
    settings.current?.open(trigger, fallback)
  }

  return (
    <div className="grid h-dvh min-h-0 grid-rows-[auto_minmax(0,1fr)] sm:grid-cols-[184px_minmax(0,1fr)] sm:grid-rows-1 lg:grid-cols-[220px_minmax(0,1fr)]">
      <WorkspaceSidebar
        ref={sidebar}
        taskId={taskId}
        workspacePath={workspacePath}
        canCreate={ready && pending === null}
        addingWorkspace={pending === "workspace"}
        addWorkspace={() => { void addWorkspace() }}
        selectTask={(id) => { setCreateError(null); setSelection({ kind: "session", id }) }}
        createTask={(path) => { void createTask(path) }}
      />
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
                  <h2 className="truncate text-xl font-semibold tracking-tight" title={workspace?.path}>{workspace?.name ?? "从本地工作区开始"}</h2>
                  <button type="button" disabled={pending !== null} onClick={() => { void (workspace ? createTask(workspace.path) : addWorkspace()) }} className="button button-secondary mt-4">
                    {workspace ? <Plus size={15} /> : <FolderPlus size={15} />}
                    {pending === "workspace" ? "正在选择…" : pending === "session" ? "正在创建…" : workspace ? "新建会话" : "添加工作区"}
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
