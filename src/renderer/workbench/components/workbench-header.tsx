import { FolderOpen, Settings } from "lucide-react"
import { Link } from "react-router"
import type { TaskSummary } from "../../../shared/workbench.ts"
import { taskStatus } from "../constant.ts"

export function WorkbenchHeader({ task }: { task: TaskSummary | undefined }) {
  const status = task && taskStatus[task.status]

  return (
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-2 sm:px-6">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate text-sm font-semibold">{task?.title ?? "工作台"}</h1>
          {status && (
            <span role="status" className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted">
              <span className={`size-1.5 rounded-full ${status.dot}`} />
              {status.label}
            </span>
          )}
        </div>
        {task && (
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-muted">
            <FolderOpen size={13} className="shrink-0" />
            <code title={task.workspace} className="truncate text-[11px]">{task.workspace}</code>
          </div>
        )}
      </div>
      <Link to="/settings" className="button button-quiet min-h-8 gap-1.5 px-2 font-medium">
        <Settings size={15} className="text-muted" />
        设置
      </Link>
    </header>
  )
}
