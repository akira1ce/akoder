import { MessageSquare, SquarePen, Terminal } from "lucide-react"
import { taskStatus } from "./task-status.ts"
import { useWorkbench } from "./workbench-store.ts"

interface SidebarProps {
  taskId: string | null
  canCreate: boolean
  creating: boolean
  selectTask(id: string): void
  createTask(): void
}

export function TaskSidebar({ taskId, canCreate, creating, selectTask, createTask }: SidebarProps) {
  const tasks = useWorkbench((state) => state.tasks)

  return (
    <aside className="flex min-h-0 min-w-0 flex-col border-b border-line bg-sidebar px-3 pt-2 sm:border-r sm:border-b-0 sm:pt-3">
      <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-stretch sm:gap-2">
        <div className="flex h-8 items-center gap-2 px-2">
          <Terminal size={17} className="shrink-0 text-muted" />
          <span className="text-sm font-semibold tracking-tight">Akoder</span>
        </div>
        <button type="button" disabled={!canCreate || creating} onClick={createTask} className="button button-quiet min-h-8 px-2 font-medium sm:justify-start">
          <SquarePen size={15} />
          {creating ? "正在选择…" : "新建任务"}
        </button>
      </div>
      <nav aria-label="任务" className="mt-1 -mx-1 min-h-0 min-w-0 overflow-x-auto px-1 pb-2 sm:mt-6 sm:overflow-x-hidden sm:overflow-y-auto sm:pb-4">
        <h2 className="mb-1.5 hidden px-2 text-xs font-medium text-muted sm:block">任务</h2>
        <ul className="flex gap-1 py-0.5 sm:flex-col">
          {tasks.map((item) => {
            const selected = item.id === taskId
            const folder = item.workspace.split(/[\\/]/).at(-1) || item.workspace
            return (
              <li key={item.id} className="min-w-0 shrink-0 sm:shrink">
                <button
                  type="button"
                  aria-current={selected ? "page" : undefined}
                  title={`${item.title} (${item.workspace})`}
                  onClick={() => selectTask(item.id)}
                  className={`flex min-h-10 w-full min-w-0 max-w-44 items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] focus-visible:-outline-offset-2 motion-safe:transition-colors sm:max-w-none ${selected ? "bg-accent-soft" : "hover:bg-accent-soft/65"}`}
                >
                  <MessageSquare size={14} className="mt-0.5 shrink-0 text-muted" />
                  <span className="min-w-0 leading-4">
                    <span className="block truncate font-medium">{item.title}</span>
                    <code className="block truncate text-[11px] leading-4 text-muted">{folder}</code>
                  </span>
                  {item.status !== "idle" && (
                    <span className="mt-1.5 ml-auto flex shrink-0 items-center">
                      <span className={`size-1.5 rounded-full ${taskStatus[item.status].dot}`} />
                      <span className="sr-only">{taskStatus[item.status].label}</span>
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
    </aside>
  )
}
