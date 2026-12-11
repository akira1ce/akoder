import { FolderOpen } from "lucide-react"
import type { ReactNode } from "react"
import type { TaskSummary } from "../../../shared/workbench.ts"
import { taskStatus } from "../constant.ts"

export function WorkbenchHeader({ task, children }: { task: TaskSummary | undefined; children?: ReactNode }) {
  const status = task && taskStatus[task.status]

  return (
    <header className="sticky top-0 z-10 flex min-h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-2 [-webkit-app-region:drag] sm:px-6">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2.5">
          {status && (
            <span role="status" className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted">
              <span className={`size-1.5 rounded-full ${status.dot}`} />
            </span>
          )}
          <h1 className="truncate text-sm font-semibold">{task?.title ?? "工作台"}</h1>
        </div>
        {task && (
          <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-muted">
            <FolderOpen size={13} className="shrink-0" />
            <code title={task.workspace} className="truncate text-[11px]">{task.workspace}</code>
          </div>
        )}
      </div>
      {children && <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">{children}</div>}
    </header>
  )
}
