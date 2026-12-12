import { ArrowUp, CornerDownLeft, Square, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import { Link } from "react-router"
import { useShallow } from "zustand/react/shallow"
import type { ModelRef } from "../../../shared/providers.ts"
import type { WorkbenchApi } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"
import { errorText } from "../../error-text.ts"
import { useSettings } from "../../settings/store.ts"
import { composerPrompt } from "../composer-content.ts"
import { emptyDraft } from "../constant.ts"
import { useWorkbench, workbenchActions } from "../store.ts"
import { ComposerInput } from "./composer-input.tsx"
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
  const queue = useWorkbench(useShallow((state) => taskId ? state.views[taskId]?.queue ?? null : null))
  const providers = useSettings((state) => state.providers)
  const active = status === "running" || status === "waiting"
  const draft = useWorkbench((state) => taskId ? state.drafts[taskId] ?? emptyDraft : emptyDraft)
  const hasProviders = providers.some((item) => item.configured)
  const provider = providers.find((item) => item.configured && item.id === model?.providerId)
  const selected = provider?.models.find((item) => item.id === model?.modelId)
  const modelLabel = provider && selected ? `${selected.name} · ${provider.name}`
    : model ? `${model.modelId}（不可用）` : "选择模型"
  const canEdit = Boolean(status)
  const prompt = composerPrompt(draft.parts)
  const ready = canEdit && Boolean(selected) && !draft.pending && Boolean(prompt)
  const canSend = ready && !active
  // While the turn runs, the same input inserts an instruction into it.
  const canSteer = ready && active && queue !== null
  const canCompact = Boolean(selected) && (context?.tokens ?? 0) > 0 && !active && !draft.pending
  const canCancel = active && (!draft.pending || draft.pending === "compact")
  const [steerMode, setSteerMode] = useState<"steer" | "followUp">("followUp")
  // `⇧⌘M` in a dev build shows sample queued instructions, so the layout can be checked without
  // running a real turn.
  const [mock, setMock] = useState(() => import.meta.env.DEV && localStorage.getItem("akoder:mock-queue") === "1")
  const [mockItems, setMockItems] = useState<{ text: string; mode: "steer" | "followUp" }[]>([
    { text: "顺便把 README 更新一下", mode: "followUp" },
    { text: "这个名字改成 useEvent", mode: "steer" },
  ])
  const mocked = import.meta.env.DEV && mock
  const queued = [
    ...(queue?.followUp ?? []).map((text) => ({ text, mode: "followUp" as const })),
    ...(queue?.steering ?? []).map((text) => ({ text, mode: "steer" as const })),
  ]
  const queuedItems = mocked ? mockItems : queued
  const running = active || mocked
  const actionLabel = active
    ? steerMode === "steer" ? "插入到当前任务" : "排到本轮结束后"
    : "发送指令"

  useEffect(() => {
    if (!import.meta.env.DEV) return
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || event.key.toLowerCase() !== "m") return
      event.preventDefault()
      setMock((current) => {
        localStorage.setItem("akoder:mock-queue", current ? "0" : "1")
        return !current
      })
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  async function removeQueued(mode: "steer" | "followUp", text: string) {
    if (mocked) {
      setMockItems((current) => current.filter((item) => item.text !== text || item.mode !== mode))
      return
    }
    if (!taskId) return
    try {
      workbenchActions.receiveTask(await api.removeQueuedTask(taskId, mode, text))
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, "无法移除这条排队。") })
    }
  }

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

  async function submit(action: "send" | "cancel" | "steer") {
    if (!taskId || (action === "send" ? !canSend : action === "steer" ? !canSteer : !canCancel)) return

    workbenchActions.updateDraft(taskId, {
      pending: action === "cancel" ? "cancel" : "send", error: null,
      sendingRevision: action === "send" ? useWorkbench.getState().views[taskId]?.revision : undefined,
    })
    try {
      if (action === "send") {
        workbenchActions.receiveTask(await api.runTask(taskId, prompt))
        workbenchActions.updateDraft(taskId, { parts: [] })
      } else if (action === "steer") {
        workbenchActions.receiveTask(await api.steerTask(taskId, prompt, steerMode))
        workbenchActions.updateDraft(taskId, { parts: [] })
      } else {
        await api.cancelTask(taskId)
      }
    } catch (cause) {
      workbenchActions.updateDraft(taskId, {
        error: errorText(cause, action === "steer" ? "无法插入指令。" : action === "send" ? "无法发送指令。" : "无法停止任务。"),
      })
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
      {running && queuedItems.length > 0 && (
        <div className="content-width relative z-0 mx-auto -mb-2 max-w-[740px] rounded-t-2xl border border-b-0 border-line bg-surface px-3 pt-2 pb-3.5">
          <ul aria-label="排队中的指令" className="space-y-px">
            {queuedItems.map((item, index) => (
              <li
                key={`${item.mode}-${index}`}
                className="group/queued flex items-center gap-2 rounded-lg px-1 py-1 text-[13px] text-muted"
              >
                <CornerDownLeft size={13} aria-hidden="true" className="shrink-0 opacity-70" />
                <span className="min-w-0 flex-1 truncate" title={item.text}>{item.text}</span>
                {item.mode === "steer" && (
                  <span className="shrink-0 text-[11px] text-muted/80 opacity-0 group-hover/queued:opacity-100 group-focus-within/queued:opacity-100">
                    插一句
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`移除这条排队：${item.text}`}
                  title="移除"
                  onClick={() => { void removeQueued(item.mode, item.text) }}
                  className="grid size-6 shrink-0 place-items-center rounded text-muted opacity-0 not-disabled:hover:text-danger group-hover/queued:opacity-100 group-focus-within/queued:opacity-100 focus-visible:opacity-100 focus-visible:-outline-offset-1"
                >
                  <Trash2 size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form
        aria-label="任务指令"
        className="content-width relative z-10 rounded-2xl border border-line bg-canvas shadow-xs focus-within:border-focus/65 focus-within:ring-2 focus-within:ring-focus/15"
        onSubmit={(event) => {
          event.preventDefault()
          // The mock exists to look at the layout; it must never spend a real turn.
          if (mocked) return
          void submit(active ? "steer" : "send")
        }}
      >
        <ComposerInput
          key={taskId}
          api={api}
          taskId={taskId}
          draft={draft}
          disabled={!canEdit}
          canSend={canSend || canSteer}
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
          {running ? (
            <div role="group" aria-label="插入方式" className="flex shrink-0 items-center rounded-lg bg-surface p-0.5 text-xs">
              {([["followUp", "本轮结束后"], ["steer", "插一句"]] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={steerMode === value}
                  title={value === "steer" ? "在下一个步骤插入当前轮" : "等本轮结束后再发送（默认）"}
                  onClick={() => setSteerMode(value)}
                  className="rounded-md px-2 py-1 text-muted aria-pressed:bg-canvas aria-pressed:text-ink aria-pressed:shadow-xs"
                >
                  {label}
                </button>
              ))}
            </div>
          ) : selected && (
            <p className="hidden min-w-0 items-center gap-1.5 px-1 text-xs text-muted sm:flex">
              <CornerDownLeft size={14} className="shrink-0" />
              <span className="truncate">Enter 发送 · Shift + Enter 换行</span>
            </p>
          )}
          {running && (
            <Button
              htmlType="button"
              variant="outline"
              size="sm"
              icon={<Square className="size-[10px]" fill="currentColor" />}
              aria-label="停止任务"
              title="停止任务"
              className="ml-auto rounded-full text-muted"
              disabled={!canCancel}
              onClick={() => { void submit("cancel") }}
            />
          )}
          <Button
            htmlType="submit"
            size="sm"
            icon={<ArrowUp className="size-[17px]" strokeWidth={2.3} />}
            aria-label={actionLabel}
            title={actionLabel}
            className={running ? "rounded-full" : "ml-auto rounded-full"}
            disabled={active ? !canSteer : !canSend}
          />
        </div>
      </form>
    </footer>
  )
}
