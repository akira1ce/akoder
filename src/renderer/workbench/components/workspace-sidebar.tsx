import * as Collapsible from "@animate-ui/react/primitives/radix-ui/collapsible"
import { ChevronRight, FolderPlus, MessageSquare, Plus, Settings, Terminal } from "lucide-react"
import { useImperativeHandle, useRef, useState, type Ref } from "react"
import { Link } from "react-router"
import type { TaskSummary } from "../../../shared/workbench.ts"
import { taskStatus } from "../constant.ts"
import { useWorkbench } from "../store.ts"

export interface WorkspaceSidebarHandle {
  reveal(path: string): void
}

interface SidebarProps {
  taskId: string | null
  workspacePath: string | undefined
  canCreate: boolean
  addingWorkspace: boolean
  addWorkspace(): void
  selectTask(id: string): void
  createTask(workspacePath: string): void
  ref: Ref<WorkspaceSidebarHandle>
}

export function WorkspaceSidebar({
  taskId, workspacePath, canCreate, addingWorkspace, addWorkspace, selectTask, createTask, ref,
}: SidebarProps) {
  const workspaces = useWorkbench((state) => state.workspaces)
  const tasks = useWorkbench((state) => state.tasks)
  const [collapsed, setCollapsed] = useState(() => new Set<string>())
  const rows = useRef(new Map<string, HTMLLIElement>())
  const sessions = new Map<string, TaskSummary[]>()
  for (const task of tasks) {
    const group = sessions.get(task.workspace)
    if (group) group.push(task)
    else sessions.set(task.workspace, [task])
  }

  function setOpen(path: string, open: boolean) {
    setCollapsed((current) => {
      const wasOpen = !current.has(path)
      if (wasOpen === open) return current
      const next = new Set(current)
      if (open) next.delete(path)
      else next.add(path)
      return next
    })
  }

  useImperativeHandle(ref, () => ({
    reveal(path) {
      setOpen(path, true)
      requestAnimationFrame(() => rows.current.get(path)?.scrollIntoView({ block: "nearest" }))
    },
  }))

  return (
    <aside className="flex min-h-0 min-w-0 flex-col border-b border-line bg-sidebar px-3 pt-2 sm:border-r sm:border-b-0 sm:pt-3">
      <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-stretch sm:gap-2">
        <div className="flex h-8 items-center gap-2 px-2">
          <Terminal size={17} className="shrink-0 text-muted" />
          <span className="text-sm font-semibold tracking-tight">Akoder</span>
        </div>
        <button type="button" disabled={!canCreate} onClick={addWorkspace} className="button button-quiet min-h-8 px-2 font-medium sm:justify-start">
          <FolderPlus size={15} />
          {addingWorkspace ? "正在选择…" : "添加工作区"}
        </button>
      </div>
      <nav aria-label="工作区和会话" className="mt-1 -mx-1 max-h-52 min-h-0 overflow-y-auto px-1 pb-2 sm:mt-5 sm:max-h-none sm:pb-4">
        <ul className="space-y-1 py-0.5">
          {workspaces.map((item) => {
            const group = sessions.get(item.path)
            const selected = item.path === workspacePath && taskId === null
            return (
              <Collapsible.Root key={item.path} open={!collapsed.has(item.path)} onOpenChange={(open) => setOpen(item.path, open)} asChild>
                <li ref={(element) => {
                  if (element) rows.current.set(item.path, element)
                  else rows.current.delete(item.path)
                }}>
                  <div className={`flex min-w-0 items-center gap-0.5 rounded-lg ${selected ? "bg-accent-soft" : ""}`}>
                    <Collapsible.Trigger title={item.path} className="group flex min-h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 text-left text-[13px] font-semibold hover:bg-accent-soft/65 focus-visible:-outline-offset-2">
                      <ChevronRight size={14} className="shrink-0 text-muted group-data-[state=open]:rotate-90 motion-safe:transition-transform" />
                      <span className="truncate">{item.name}</span>
                    </Collapsible.Trigger>
                    <button
                      type="button"
                      disabled={!canCreate}
                      aria-label={`在 ${item.name} 新建会话`}
                      title="新建会话"
                      onClick={() => createTask(item.path)}
                      className="button button-quiet min-h-8 w-8 px-0 text-muted focus-visible:-outline-offset-2"
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                  <Collapsible.Content className="overflow-hidden">
                    {group ? (
                      <ul className="mt-0.5 space-y-0.5 pl-4">
                        {group.map((session) => (
                          <li key={session.id}>
                            <button
                              type="button"
                              aria-current={session.id === taskId ? "page" : undefined}
                              title={session.title}
                              onClick={() => selectTask(session.id)}
                              className={`flex min-h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-[13px] focus-visible:-outline-offset-2 motion-safe:transition-colors ${session.id === taskId ? "bg-accent-soft" : "hover:bg-accent-soft/65"}`}
                            >
                              <MessageSquare size={13} className="shrink-0 text-muted" />
                              <span className="truncate">{session.title}</span>
                              {session.status !== "idle" && (
                                <span className="ml-auto flex shrink-0 items-center">
                                  <span className={`size-1.5 rounded-full ${taskStatus[session.status].dot}`} />
                                  <span className="sr-only">{taskStatus[session.status].label}</span>
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="py-1.5 pl-8 text-xs text-muted">暂无会话</p>
                    )}
                  </Collapsible.Content>
                </li>
              </Collapsible.Root>
            )
          })}
        </ul>
      </nav>
      <div className="mt-auto shrink-0 border-t border-line py-2">
        <Link to="/settings" className="button button-quiet min-h-8 w-full justify-start px-2 font-medium hover:bg-accent-soft">
          <Settings size={15} className="text-muted" />
          设置
        </Link>
      </div>
    </aside>
  )
}
