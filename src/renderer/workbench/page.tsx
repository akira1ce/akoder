import { FileDiff, FolderPlus, Plus } from "lucide-react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import type { TurnChanges, WorkbenchApi } from "../../shared/workbench.ts"
import { Button } from "../components/button.tsx"
import { errorText } from "../error-text.ts"
import { Composer } from "./components/composer.tsx"
import { TaskConversation } from "./components/task-conversation.tsx"
import { TaskNotices } from "./components/task-notices.tsx"
import { ChangeDiffPanel, DiffDivider } from "./components/turn-changes.tsx"
import { WorkbenchHeader } from "./components/workbench-header.tsx"
import { WorkspaceSidebar, type WorkspaceSidebarHandle } from "./components/workspace-sidebar.tsx"
import { latestTurnChanges } from "./conversation.ts"
import { useWorkbench, workbenchActions } from "./store.ts"

export function WorkbenchPage({ api }: { api: WorkbenchApi }) {
  const [pending, setPending] = useState<"workspace" | "session" | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [diff, setDiff] = useState<{ taskId: string; historical?: TurnChanges } | null>(null)
  const [diffSize, setDiffSize] = useState(48)
  const diffButton = useRef<HTMLButtonElement>(null)
  const sidebar = useRef<WorkspaceSidebarHandle>(null)
  const viewport = useRef<HTMLElement>(null)
  const following = useRef(true)
  const selection = useWorkbench((state) => state.selection)
  const taskId = selection?.kind === "session" ? selection.id : null
  const task = useWorkbench((state) => state.tasks.find((item) => item.id === taskId))
  const history = useWorkbench((state) => taskId ? state.histories[taskId]?.page : undefined)
  const latest = history && latestTurnChanges(history.entries)
  const openDiff = diff?.taskId === taskId ? diff : null
  const diffOpen = Boolean(openDiff)
  const busy = task?.status === "running" || task?.status === "waiting"
  const workspacePath = selection?.kind === "workspace" ? selection.path : task?.workspace
  const workspace = useWorkbench((state) => state.workspaces.find((item) => item.path === workspacePath))

  const openTurnChanges = useCallback((changes: TurnChanges) => {
    if (taskId) setDiff({ taskId, ...(changes.id !== latest?.id && { historical: changes }) })
  }, [taskId, latest?.id])

  function closeDiff() {
    setDiff(null)
    diffButton.current?.focus()
  }

  const scrollToLatest = useCallback(() => {
    const element = viewport.current
    if (following.current && element) element.scrollTop = element.scrollHeight
  }, [])

  useLayoutEffect(() => {
    following.current = true
    if (taskId) scrollToLatest()
  }, [taskId, scrollToLatest])

  useLayoutEffect(() => { scrollToLatest() }, [diffOpen, diffSize, scrollToLatest])

  // A Vibe Island jump rule (or a notification) asks for one session by URL.
  useEffect(() => {
    function show(id: string) {
      setDiff(null)
      workbenchActions.select({ kind: "session", id })
    }
    const unsubscribe = api.onFocusTask(show)
    void api.consumeFocusRequest().then((id) => { if (id) show(id) })
    return unsubscribe
  }, [api])

  async function addWorkspace() {
    if (pending) return

    setPending("workspace")
    setCreateError(null)
    try {
      const added = await api.addWorkspace()
      if (!added) return
      setDiff(null)
      workbenchActions.receiveWorkspace(added)
      const session = useWorkbench.getState().tasks.find((item) => item.workspace === added.path)
      workbenchActions.select(session ? { kind: "session", id: session.id } : { kind: "workspace", path: added.path })
      sidebar.current?.reveal(added.path)
    } catch (cause) {
      setCreateError(errorText(cause, "无法添加工作区。"))
    } finally {
      setPending(null)
    }
  }

  async function createTask(path: string) {
    if (pending) return

    setPending("session")
    setCreateError(null)
    try {
      const view = await api.createTask(path)
      setDiff(null)
      workbenchActions.receiveTask(view)
      workbenchActions.select({ kind: "session", id: view.id })
      sidebar.current?.reveal(path)
    } catch (cause) {
      setCreateError(errorText(cause, "无法新建会话。"))
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="grid h-dvh min-h-0 grid-rows-[auto_minmax(0,1fr)] sm:grid-cols-[184px_minmax(0,1fr)] sm:grid-rows-1 lg:grid-cols-[220px_minmax(0,1fr)]">
      <WorkspaceSidebar
        ref={sidebar}
        taskId={taskId}
        workspacePath={workspacePath}
        canCreate={pending === null}
        addingWorkspace={pending === "workspace"}
        addWorkspace={() => { void addWorkspace() }}
        selectTask={(id) => { setCreateError(null); setDiff(null); workbenchActions.select({ kind: "session", id }) }}
        createTask={(path) => { void createTask(path) }}
        deleteTask={async (id) => {
          await api.deleteTask(id)
          workbenchActions.removeTask(id)
        }}
        renameTask={async (id, title) => {
          workbenchActions.receiveTask(await api.renameTask(id, title))
        }}
      />
      <div className="flex min-h-0 min-w-0">
        <main
          ref={viewport}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
          onScroll={({ currentTarget }) => {
            const { scrollHeight, scrollTop, clientHeight } = currentTarget
            following.current = scrollHeight - scrollTop - clientHeight < 72
          }}
        >
          <div className="flex min-h-full flex-col">
            <WorkbenchHeader task={task}>
              {taskId && (
                <Button ref={diffButton} variant="ghost" size="sm" icon={<FileDiff />} aria-controls="workbench-diff"
                  aria-expanded={Boolean(openDiff && !openDiff.historical)}
                  onClick={() => openDiff && !openDiff.historical ? closeDiff() : setDiff({ taskId })}>
                  变更
                </Button>
              )}
            </WorkbenchHeader>
            {createError && (
              <div className="shrink-0 px-4 pt-3 sm:px-7">
                <p role="alert" className="content-width rounded-xl border border-line bg-danger-soft p-3 text-sm text-danger wrap-anywhere">{createError}</p>
              </div>
            )}
            {taskId ? (
              <TaskConversation key={taskId} taskId={taskId} api={api} viewport={viewport} onContentChange={scrollToLatest} onOpenChanges={openTurnChanges} />
            ) : (
              <div className="grid flex-1 place-items-center px-4 py-6">
                <div className="w-full max-w-96 text-center">
                  <h2 className="truncate text-xl font-semibold tracking-tight" title={workspace?.path}>{workspace?.name ?? "从本地工作区开始"}</h2>
                  <Button
                    variant="outline"
                    icon={workspace ? <Plus /> : <FolderPlus />}
                    disabled={pending !== null}
                    onClick={() => { void (workspace ? createTask(workspace.path) : addWorkspace()) }}
                    className="mt-4"
                  >
                    {pending === "workspace" ? "正在选择…" : pending === "session" ? "正在创建…" : workspace ? "新建会话" : "添加工作区"}
                  </Button>
                </div>
              </div>
            )}
            <Composer api={api} taskId={taskId} />
          </div>
        </main>
        {taskId && openDiff && (
          <>
            <DiffDivider size={diffSize} setSize={setDiffSize} />
            <ChangeDiffPanel key={taskId} api={api} taskId={taskId} changes={openDiff.historical ?? latest}
              latest={!openDiff.historical} busy={busy} loading={!history && !openDiff.historical} size={diffSize} onClose={closeDiff} />
          </>
        )}
      </div>
      <TaskNotices />
    </div>
  )
}
