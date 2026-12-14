import { FolderPlus, PanelLeftOpen, PanelRight, Plus } from "lucide-react"
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { useNavigate } from "react-router"
import type { TurnChanges, WorkbenchApi } from "../../shared/workbench.ts"
import { Button } from "../components/button.tsx"
import { errorText } from "../error-text.ts"
import { Composer } from "./components/composer.tsx"
import { TaskConversation } from "./components/task-conversation.tsx"
import { TaskNotices } from "./components/task-notices.tsx"
import { CommandPalette, type PaletteCommand } from "./components/command-palette.tsx"
import { PanelPicker, type PanelTool } from "./components/panel-tools.tsx"
import { PanelTabs, type PanelTab } from "./components/panel-tabs.tsx"
import { TerminalPanel } from "./components/terminal-panel.tsx"
import { ChangesPanel, DiffDivider } from "./components/turn-changes.tsx"
import { WorkbenchHeader } from "./components/workbench-header.tsx"
import { WorkspaceSidebar, type WorkspaceSidebarHandle } from "./components/workspace-sidebar.tsx"
import { latestTurnChanges } from "./conversation.ts"
import { setProviders, useSettings } from "../settings/store.ts"
import { useWorkbench, workbenchActions } from "./store.ts"

const sidebarWidthKey = "akoder:sidebar-width"
const sidebarOpenKey = "akoder:sidebar-open"

function storedNumber(key: string, fallback: number) {
  const value = Number(localStorage.getItem(key))
  return Number.isFinite(value) && value >= 180 && value <= 420 ? value : fallback
}

function storedFlag(key: string, fallback: boolean) {
  const value = localStorage.getItem(key)
  return value === null ? fallback : value === "1"
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // A blocked storage only loses the remembered layout.
  }
}

const minSidebar = 180
const maxSidebar = 420

/** The changes view is a singleton: its tab exists once, however often it is opened. */
const changesTab: PanelTab = { id: "changes", tool: "changes", title: "变更" }

export function WorkbenchPage({ api }: { api: WorkbenchApi }) {
  const [pending, setPending] = useState<"workspace" | "session" | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [diff, setDiff] = useState<{ taskId: string; historical?: TurnChanges } | null>(null)
  const [diffSize, setDiffSize] = useState(48)
  const [panelOpen, setPanelOpen] = useState(false)
  const [tabs, setTabs] = useState<PanelTab[]>([])
  const [activeTab, setActiveTab] = useState<string | null>(null)
  const [sidebarWidth, setSidebarWidth] = useState(storedNumber(sidebarWidthKey, 220))
  const [sidebarOpen, setSidebarOpen] = useState(() => storedFlag(sidebarOpenKey, true))
  const [paletteOpen, setPaletteOpen] = useState(false)
  const navigate = useNavigate()
  const diffButton = useRef<HTMLButtonElement>(null)
  /** Terminal numbers count up while any terminal is open, and start over at 1 once none is. */
  const terminalCount = useRef(0)
  const sidebar = useRef<WorkspaceSidebarHandle>(null)
  const viewport = useRef<HTMLElement>(null)
  const following = useRef(true)
  const selection = useWorkbench((state) => state.selection)
  const taskId = selection?.kind === "session" ? selection.id : null
  const task = useWorkbench((state) => state.tasks.find((item) => item.id === taskId))
  const history = useWorkbench((state) => taskId ? state.histories[taskId]?.page : undefined)
  const latest = history && latestTurnChanges(history.entries)
  const openDiff = diff?.taskId === taskId ? diff : null
  const panelVisible = Boolean(taskId) && panelOpen
  const activeEntry = panelVisible ? tabs.find((tab) => tab.id === activeTab) : undefined

  /** Opens the tool in a new tab — a fresh shell for a terminal, the existing tab for changes. */
  function openTool(tool: PanelTool["id"]) {
    setPanelOpen(true)
    if (tool === "changes") {
      setTabs((current) => (current.some((tab) => tab.id === changesTab.id) ? current : [...current, changesTab]))
      setActiveTab(changesTab.id)
      return
    }
    const number = ++terminalCount.current
    const id = `terminal-${number}`
    setTabs((current) => [...current, { id, tool: "terminal", title: `终端 ${number}` }])
    setActiveTab(id)
  }

  function closeTab(id: string) {
    const index = tabs.findIndex((tab) => tab.id === id)
    const rest = tabs.filter((tab) => tab.id !== id)
    setTabs(rest)
    // Closing the visible tab falls back to its left neighbour, then to the picker.
    if (activeTab === id) setActiveTab(rest[Math.min(index, rest.length) - 1]?.id ?? null)
    setDiff(null)
    // Counting restarts only when the last terminal is gone, so no number is ever reused in place.
    if (!rest.some((tab) => tab.tool === "terminal")) terminalCount.current = 0
    // Nothing left to show: collapse the panel instead of leaving an empty picker behind.
    if (!rest.length) {
      setPanelOpen(false)
      diffButton.current?.focus()
    }
  }

  function moveTab(id: string, index: number) {
    setTabs((current) => {
      const from = current.findIndex((tab) => tab.id === id)
      if (from < 0 || from === index) return current
      const next = [...current]
      const [tab] = next.splice(from, 1)
      next.splice(Math.max(0, Math.min(next.length, index)), 0, tab)
      return next
    })
  }
  const busy = task?.status === "running" || task?.status === "waiting"
  const workspacePath = selection?.kind === "workspace" ? selection.path : task?.workspace
  const workspace = useWorkbench((state) => state.workspaces.find((item) => item.path === workspacePath))

  const openTurnChanges = useCallback((changes: TurnChanges) => {
    if (!taskId) return
    setTabs((current) => (current.some((tab) => tab.id === changesTab.id) ? current : [...current, changesTab]))
    setActiveTab(changesTab.id)
    setPanelOpen(true)
    // A past turn is passed explicitly; the latest one is read from the history.
    setDiff(changes.id !== latest?.id ? { taskId, historical: changes } : null)
  }, [taskId, latest?.id])

  function pickTool(next: PanelTool) {
    setDiff(null)
    openTool(next.id)
  }

  /** The header button toggles the panel; opening it keeps the tab that was showing. */
  function togglePanel() {
    if (panelOpen) {
      setPanelOpen(false)
      diffButton.current?.focus()
    } else {
      setPanelOpen(true)
      if (!activeTab) openTool("changes")
    }
  }



  const scrollToLatest = useCallback(() => {
    const element = viewport.current
    if (following.current && element) element.scrollTop = element.scrollHeight
  }, [])

  useEffect(() => {
    remember(sidebarWidthKey, String(sidebarWidth))
  }, [sidebarWidth])

  useEffect(() => {
    remember(sidebarOpenKey, sidebarOpen ? "1" : "0")
  }, [sidebarOpen])

  // ⌘B toggles the sidebar, ⌘L the right panel, ⌘, opens settings.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === "k") {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      } else if (key === "b") {
        event.preventDefault()
        setSidebarOpen((open) => !open)
      } else if (key === "l" && taskId) {
        event.preventDefault()
        togglePanel()
      } else if (key === ",") {
        event.preventDefault()
        navigate("/settings")
      } else if (key === "d" && event.shiftKey && taskId) {
        event.preventDefault()
        openTool("changes")
      } else if (key === "t" && event.shiftKey && taskId) {
        event.preventDefault()
        openTool("terminal")
      } else if (key === "n" && workspacePath) {
        event.preventDefault()
        void createTask(workspacePath)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [navigate, panelOpen, pending, taskId, activeTab, workspacePath])

  useLayoutEffect(() => {
    following.current = true
    if (taskId) scrollToLatest()
  }, [taskId, scrollToLatest])

  useLayoutEffect(() => { scrollToLatest() }, [panelOpen, diffSize, scrollToLatest])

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

  const providers = useSettings((state) => state.providers)
  const taskView = useWorkbench((state) => taskId ? state.views[taskId] : undefined)
  const context = taskView?.context ?? null

  function switchModel(providerId: string, modelId: string) {
    if (!taskId) return
    void api.setTaskModel(taskId, { providerId, modelId }).then(workbenchActions.receiveTask, () => {})
  }

  const paletteCommands: PaletteCommand[] = [
    { id: "add-workspace", label: "添加工作区", disabled: pending !== null, run: () => { void addWorkspace() } },
    {
      id: "new-session", label: "新建会话", hint: "⌘N", disabled: !workspacePath || pending !== null,
      run: () => { if (workspacePath) void createTask(workspacePath) },
    },
    {
      id: "toggle-sidebar", label: sidebarOpen ? "收起侧边栏" : "展开侧边栏", hint: "⌘B",
      run: () => setSidebarOpen(!sidebarOpen),
    },
    {
      id: "toggle-panel", label: panelOpen ? "收起右侧面板" : "展开右侧面板", hint: "⌘L",
      disabled: !taskId, run: togglePanel,
    },
    { id: "settings", label: "打开设置", hint: "⌘,", run: () => navigate("/settings") },
    ...(taskId ? [
      { id: "changes", label: "打开变更面板", hint: "⇧⌘D", run: () => openTool("changes") },
      { id: "terminal", label: "新建终端", hint: "⇧⌘T", run: () => openTool("terminal") },
      {
        id: "compact", label: "压缩上下文", hint: context?.tokens ? `≈${context.tokens}` : undefined,
        disabled: !context || (context.tokens ?? 0) === 0 || busy,
        run: () => { void api.compactTask(taskId).catch(() => {}) },
      },
      ...providers.filter((provider) => provider.configured).flatMap((provider) => provider.models.map((model) => ({
        id: `model:${provider.id}:${model.id}`,
        label: `切换模型：${model.name} · ${provider.name}`,
        disabled: busy,
        run: () => switchModel(provider.id, model.id),
      }))),
    ] : []),
  ]

  const paletteSessions = useWorkbench((state) => state.tasks).map((item) => {
    const name = useWorkbench.getState().workspaces.find((workspace) => workspace.path === item.workspace)?.name
    return { id: item.id, label: item.title, workspace: name ?? item.workspace }
  })

  const panelHeader = tabs.length > 0 && (
    <header
      className="flex shrink-0 items-center gap-x-3 border-b border-line px-3 [-webkit-app-region:drag]"
      // Exactly the height of the workbench header beside it.
      style={{ height: "var(--app-bar-height)" }}
    >
      <PanelTabs
        tabs={tabs}
        active={activeTab}
        onActivate={(id) => { setActiveTab(id); setDiff(null) }}
        onClose={closeTab}
        onAdd={(next) => { setDiff(null); openTool(next.id) }}
        onMove={moveTab}
      />
    </header>
  )

  return (
    <div className="flex h-dvh min-h-0">
      {sidebarOpen && <WorkspaceSidebar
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
        removeWorkspace={async (path) => {
          await api.removeWorkspace(path)
          setDiff(null)
          workbenchActions.removeWorkspace(path)
        }}
        onSearch={() => setPaletteOpen(true)}
        width={sidebarWidth}
        onResize={(value) => setSidebarWidth(Math.min(maxSidebar, Math.max(minSidebar, Math.round(value))))}
        onCollapse={() => setSidebarOpen(false)}
      />}
      <div className="flex min-h-0 min-w-0 flex-1">
        <main
          ref={viewport}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
          onScroll={({ currentTarget }) => {
            const { scrollHeight, scrollTop, clientHeight } = currentTarget
            following.current = scrollHeight - scrollTop - clientHeight < 72
          }}
        >
          <div className="flex min-h-full flex-col">
            <WorkbenchHeader task={task} leading={sidebarOpen ? undefined : (
              <Button variant="ghost" size="sm" icon={<PanelLeftOpen />} aria-label="展开侧边栏" title="展开侧边栏（⌘B）"
                className="size-[36px]" onClick={() => setSidebarOpen(true)} />
            )}>
              {taskId && (
                <Button
                  ref={diffButton}
                  variant="ghost"
                  size="sm"
                  icon={<PanelRight />}
                  aria-label="右侧面板"
                  title="右侧面板（⌘L）"
                  aria-pressed={panelOpen}
                  aria-controls="workbench-panel"
                  className="size-[32px] aria-pressed:bg-accent-soft"
                  onClick={togglePanel}
                />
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
        {taskId && (
          <>
            {panelVisible && <DiffDivider size={diffSize} setSize={setDiffSize} />}
            {/* Kept in the tree while hidden so the shell and its scrollback outlive ⌘L. */}
            <aside
              id="workbench-panel"
              aria-label="右侧面板"
              style={{ flexBasis: `${diffSize}%` }}
              className={`${panelVisible ? "flex" : "hidden"} min-h-0 min-w-0 shrink-0 flex-col overflow-hidden bg-canvas/85 backdrop-blur-xl`}
            >
              {panelHeader}
              {tabs.map((tab) => tab.tool === "terminal" && (
                <TerminalPanel
                  key={`${taskId}:${tab.id}`}
                  api={api}
                  cwd={task?.workspace ?? ""}
                  hidden={tab.id !== activeTab}
                />
              ))}
              {activeEntry?.tool === "changes" ? (
                <ChangesPanel
                  key={taskId}
                  api={api}
                  taskId={taskId}
                  changes={openDiff?.historical ?? latest}
                  latest={!openDiff?.historical}
                  busy={busy}
                  loading={!history && !openDiff?.historical}
                />
              ) : activeEntry ? null : (
                <PanelPicker onPick={pickTool} />
              )}
            </aside>
          </>
        )}
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        commands={paletteCommands}
        sessions={paletteSessions}
        onSelectSession={(id) => { setCreateError(null); setDiff(null); workbenchActions.select({ kind: "session", id }) }}
      />
      <TaskNotices />
    </div>
  )
}
