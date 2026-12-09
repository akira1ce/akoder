import { ArrowUp, CornerDownLeft, Square } from "lucide-react"
import { useRef, useState } from "react"
import type { WorkbenchApi } from "../shared/workbench.ts"
import { errorText } from "./error-text.ts"
import { useWorkbench } from "./workbench-store.ts"

interface ComposerProps {
  api?: WorkbenchApi
  taskId: string | null
  configured: boolean
  openSettings(trigger: HTMLButtonElement, fallback: HTMLTextAreaElement | null): void
}

interface Draft {
  text: string
  pending: "send" | "cancel" | null
  error: string | null
}

const emptyDraft: Draft = { text: "", pending: null, error: null }

export function Composer({ api, taskId, configured, openSettings }: ComposerProps) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [drafts, setDrafts] = useState<Partial<Record<string, Draft>>>({})
  const status = useWorkbench((state) => taskId ? state.views[taskId]?.status : undefined)
  const active = status === "running" || status === "waiting"
  const draft = (taskId && drafts[taskId]) || emptyDraft
  const canEdit = Boolean(api && status)
  const canSend = canEdit && configured && !active && !draft.pending && Boolean(draft.text.trim())
  const actionLabel = active ? "停止任务" : "发送指令"

  function updateDraft(id: string, updates: Partial<Draft>) {
    setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? emptyDraft), ...updates } }))
  }

  async function submit(action: "send" | "cancel") {
    if (!api || !taskId || draft.pending || (action === "send" ? !canSend : !active)) return

    updateDraft(taskId, { pending: action, error: null })
    try {
      if (action === "send") {
        await api.runTask(taskId, draft.text.trim())
        updateDraft(taskId, { text: "" })
      } else {
        await api.cancelTask(taskId)
      }
    } catch (cause) {
      updateDraft(taskId, { error: errorText(cause, action === "send" ? "无法发送指令。" : "无法停止任务。") })
    } finally {
      updateDraft(taskId, { pending: null })
    }
  }

  return (
    <footer className="shrink-0 px-4 pb-4 sm:px-6 sm:pb-5">
      <form
        aria-label="任务指令"
        className="content-width rounded-2xl border border-line bg-canvas shadow-xs focus-within:border-focus/65 focus-within:ring-2 focus-within:ring-focus/15"
        onSubmit={(event) => { event.preventDefault(); void submit("send") }}
      >
        <textarea
          ref={input}
          aria-label="输入任务指令"
          rows={2}
          className="block w-full resize-none rounded-t-2xl px-4 pt-3 text-sm leading-6 outline-none placeholder:text-muted"
          placeholder={canEdit ? "描述你想在工作区完成的工作…" : "打开或新建会话后即可输入指令"}
          disabled={!canEdit}
          readOnly={draft.pending === "send"}
          value={draft.text}
          onChange={(event) => { if (taskId) updateDraft(taskId, { text: event.target.value, error: null }) }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !canSend) return
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }}
        />
        {draft.error && <p role="alert" className="px-4 pb-2 text-sm text-danger wrap-anywhere">{draft.error}</p>}
        <div className="flex min-h-11 items-center gap-2 px-3 pb-2">
          {canEdit && !configured ? (
            <button type="button" aria-haspopup="dialog" className="rounded-md px-1 py-1 text-xs font-medium text-ink hover:bg-accent-soft" onClick={(event) => openSettings(event.currentTarget, input.current)}>设置 API Key 后发送</button>
          ) : canEdit ? (
            <p className="flex min-w-0 items-center gap-1.5 px-1 text-xs text-muted">
              <CornerDownLeft size={14} className="hidden shrink-0 sm:block" />
              <span>Enter 发送<span className="hidden sm:inline"> · Shift + Enter 换行</span></span>
            </p>
          ) : null}
          <button
            type={active ? "button" : "submit"}
            aria-label={actionLabel}
            title={actionLabel}
            className="button button-primary ml-auto size-8 min-h-0 rounded-full p-0"
            disabled={active ? Boolean(draft.pending) : !canSend}
            onClick={active ? () => { void submit("cancel") } : undefined}
          >
            {active ? <Square size={11} fill="currentColor" /> : <ArrowUp size={17} strokeWidth={2.3} />}
          </button>
        </div>
      </form>
    </footer>
  )
}
