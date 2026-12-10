import { ArrowUp, CornerDownLeft, Square } from "lucide-react"
import { Link } from "react-router"
import { useShallow } from "zustand/react/shallow"
import type { ModelRef } from "../../../shared/providers.ts"
import type { WorkbenchApi } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"
import { errorText } from "../../error-text.ts"
import { useSettings } from "../../settings/store.ts"
import { emptyDraft } from "../constant.ts"
import { useWorkbench, workbenchActions } from "../store.ts"
import { ContextControl } from "./context-control.tsx"
import { ModelPicker } from "./model-picker.tsx"

interface ComposerProps {
  api: WorkbenchApi
  taskId: string | null
}

export function Composer({ api, taskId }: ComposerProps) {
  const status = useWorkbench((state) => taskId ? state.views[taskId]?.status : undefined)
  const model = useWorkbench((state) => taskId ? state.views[taskId]?.model ?? null : null)
  const context = useWorkbench(useShallow((state) => taskId ? state.views[taskId]?.context ?? null : null))
  const providers = useSettings((state) => state.providers)
  const active = status === "running" || status === "waiting"
  const draft = useWorkbench((state) => taskId ? state.drafts[taskId] ?? emptyDraft : emptyDraft)
  const hasProviders = providers.some((item) => item.configured)
  const provider = providers.find((item) => item.configured && item.id === model?.providerId)
  const selected = provider?.models.find((item) => item.id === model?.modelId)
  const modelLabel = provider && selected ? `${selected.name} · ${provider.name}`
    : model ? `${model.modelId}（不可用）` : "选择模型"
  const canEdit = Boolean(status)
  const canSend = canEdit && Boolean(selected) && !active && !draft.pending && Boolean(draft.text.trim())
  const canCompact = Boolean(selected) && (context?.tokens ?? 0) > 0 && !active && !draft.pending
  const canCancel = active && (!draft.pending || draft.pending === "compact")
  const actionLabel = active ? "停止任务" : "发送指令"

  async function chooseModel(value: ModelRef) {
    if (!taskId || active || draft.pending) return

    workbenchActions.updateDraft(taskId, { pending: "model", error: null })
    try {
      workbenchActions.receiveTask(await api.setTaskModel(taskId, value))
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, "无法切换模型。") })
    } finally {
      workbenchActions.updateDraft(taskId, { pending: null })
    }
  }

  async function submit(action: "send" | "cancel") {
    if (!taskId || (action === "send" ? !canSend : !canCancel)) return

    workbenchActions.updateDraft(taskId, {
      pending: action, error: null,
      sendingRevision: action === "send" ? useWorkbench.getState().views[taskId]?.revision : undefined,
    })
    try {
      if (action === "send") {
        workbenchActions.receiveTask(await api.runTask(taskId, draft.text.trim()))
        workbenchActions.updateDraft(taskId, { text: "" })
      } else {
        await api.cancelTask(taskId)
      }
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, action === "send" ? "无法发送指令。" : "无法停止任务。") })
    } finally {
      workbenchActions.updateDraft(taskId, { pending: null, sendingRevision: undefined })
    }
  }

  async function compact() {
    if (!taskId || !canCompact) return
    workbenchActions.updateDraft(taskId, { pending: "compact", error: null })
    try {
      await api.compactTask(taskId)
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, "无法压缩上下文。") })
    } finally {
      if (useWorkbench.getState().drafts[taskId]?.pending === "compact") {
        workbenchActions.updateDraft(taskId, { pending: null })
      }
    }
  }

  return (
    <footer className="sticky bottom-0 z-10 shrink-0 bg-canvas px-4 pb-4 sm:px-6 sm:pb-5">
      <form
        aria-label="任务指令"
        className="content-width rounded-2xl border border-line bg-canvas shadow-xs focus-within:border-focus/65 focus-within:ring-2 focus-within:ring-focus/15"
        onSubmit={(event) => { event.preventDefault(); void submit("send") }}
      >
        <textarea
          aria-label="输入任务指令"
          rows={2}
          className="block w-full resize-none rounded-t-2xl px-4 pt-3 text-sm leading-6 outline-none placeholder:text-muted"
          placeholder={canEdit ? "描述你想在工作区完成的工作…" : "打开或新建会话后即可输入指令"}
          disabled={!canEdit}
          readOnly={draft.pending === "send"}
          value={draft.text}
          onChange={(event) => { if (taskId) workbenchActions.updateDraft(taskId, { text: event.target.value, error: null }) }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !canSend) return
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }}
        />
        {draft.error && <p role="alert" className="px-4 pb-2 text-sm text-danger wrap-anywhere">{draft.error}</p>}
        <div className="flex min-h-11 items-center gap-2 px-3 pb-2">
          {canEdit && (hasProviders ? (
            <ModelPicker providers={providers} value={model} label={modelLabel} disabled={active || Boolean(draft.pending)} onChange={(value) => { void chooseModel(value) }} />
          ) : (
            <Link to="/settings" className="rounded-md px-2 py-1.5 text-xs font-medium text-ink hover:bg-accent-soft">配置模型供应商</Link>
          ))}
          {selected && context && (
            <ContextControl context={context} busy={context.compacting || draft.pending === "compact"} disabled={!canCompact} onCompact={() => { void compact() }} />
          )}
          {selected && (
            <p className="hidden min-w-0 items-center gap-1.5 px-1 text-xs text-muted sm:flex">
              <CornerDownLeft size={14} className="shrink-0" />
              <span className="truncate">Enter 发送 · Shift + Enter 换行</span>
            </p>
          )}
          <Button
            htmlType={active ? "button" : "submit"}
            size="sm"
            icon={active ? <Square className="size-[11px]" fill="currentColor" /> : <ArrowUp className="size-[17px]" strokeWidth={2.3} />}
            aria-label={actionLabel}
            title={actionLabel}
            className="ml-auto rounded-full"
            disabled={active ? !canCancel : !canSend}
            onClick={active ? () => { void submit("cancel") } : undefined}
          />
        </div>
      </form>
    </footer>
  )
}
