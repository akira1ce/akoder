import { FolderOpen, KeyRound } from "lucide-react"
import type { ModelStatus, TaskSummary } from "../shared/workbench.ts"
import { taskStatus } from "./task-status.ts"

export function WorkbenchHeader({ task, model, canOpenSettings, openSettings }: {
  task: TaskSummary | undefined
  model: ModelStatus | null
  canOpenSettings: boolean
  openSettings(trigger: HTMLButtonElement): void
}) {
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
      <button
        type="button"
        className="button button-quiet min-h-8 gap-1.5 px-2 font-medium"
        title="设置 DeepSeek API Key"
        aria-label={`DeepSeek 设置${model ? (model.configured ? "，API Key 已配置" : "，API Key 未配置") : ""}`}
        aria-haspopup="dialog"
        disabled={!canOpenSettings}
        onClick={(event) => openSettings(event.currentTarget)}
      >
        <KeyRound size={14} className="shrink-0 text-muted" />
        <span className="flex items-center gap-2 max-sm:flex-col max-sm:items-start max-sm:gap-0">
          <span>DeepSeek</span>
          {model && <span className={`text-[11px] ${model.configured ? "text-positive" : "text-muted"}`}>{model.configured ? "已配置" : "未配置"}</span>}
        </span>
      </button>
    </header>
  )
}
