import { ArrowUp, CornerDownLeft, ShieldCheck, Square, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useShallow } from 'zustand/react/shallow';
import type { ModelRef } from '@/shared/providers.ts';
import type { WorkbenchApi } from '@/shared/workbench.ts';
import { Button } from '@render/components/button.tsx';
import { errorText } from '@render/error-text.ts';
import { useSettings } from '@render/pages/settings/store.ts';
import { composerPrompt } from '../utils/composer-content.ts';
import { emptyDraft } from '../utils/constant.ts';
import { useWorkbench, workbenchActions } from '../store.ts';
import { ComposerInput } from './composer-input.tsx';
import { ContextControl } from './context-control.tsx';
import { ModelPicker } from './model-picker.tsx';

interface ComposerProps {
  api: WorkbenchApi;
  taskId: string | null;
  /** Floating above the footer without taking part in its layout. */
  above?: ReactNode;
  aboveVisible?: boolean;
  /** A message was submitted; the conversation should follow the new content again. */
  onSent?: () => void;
}

export function Composer({ api, taskId, above, aboveVisible = true, onSent }: ComposerProps) {
  const status = useWorkbench((state) => (taskId ? state.views[taskId]?.status : undefined));
  const model = useWorkbench((state) => (taskId ? (state.views[taskId]?.model ?? null) : null));
  const autoApprove = useWorkbench((state) => (taskId ? (state.views[taskId]?.autoApprove ?? false) : false));
  const context = useWorkbench(useShallow((state) => (taskId ? (state.views[taskId]?.context ?? null) : null)));
  const queue = useWorkbench(useShallow((state) => (taskId ? (state.views[taskId]?.queue ?? null) : null)));
  const providers = useSettings((state) => state.providers);
  const active = status === 'running' || status === 'waiting';
  const draft = useWorkbench((state) => (taskId ? (state.drafts[taskId] ?? emptyDraft) : emptyDraft));
  const hasProviders = providers.some((item) => item.configured);
  const provider = providers.find((item) => item.configured && item.id === model?.providerId);
  const selected = provider?.models.find((item) => item.id === model?.modelId);
  const modelLabel = provider && selected ? `${selected.name} · ${provider.name}` : model ? `${model.modelId}（不可用）` : '选择模型';
  const canEdit = Boolean(status);
  const prompt = composerPrompt(draft.parts);
  const ready = canEdit && Boolean(selected) && !draft.pending && Boolean(prompt);
  const canSend = ready && !active;
  // While the turn runs, the same input inserts an instruction into it.
  const canSteer = ready && active && queue !== null;
  const canCompact = Boolean(selected) && (context?.tokens ?? 0) > 0 && !active && !draft.pending;
  const canCancel = active && (!draft.pending || draft.pending === 'compact');
  const queuedItems = [
    ...(queue?.followUp ?? []).map((text) => ({ text, mode: 'followUp' as const })),
    ...(queue?.steering ?? []).map((text) => ({ text, mode: 'steer' as const })),
  ];
  const actionLabel = active ? '排到本轮结束后' : '发送指令';
  const lastFollowUp = queue?.followUp.at(-1);

  async function removeQueued(mode: 'steer' | 'followUp', text: string) {
    if (!taskId) return;
    try {
      workbenchActions.receiveTask(await api.removeQueuedTask(taskId, mode, text));
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, '无法移除这条排队。') });
    }
  }

  async function steerQueued(mode: 'steer' | 'followUp', text: string) {
    if (!taskId) return;
    try {
      workbenchActions.receiveTask(await api.removeQueuedTask(taskId, mode, text));
      workbenchActions.receiveTask(await api.steerTask(taskId, text, 'steer'));
      onSent?.();
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, '无法插入指令。') });
    }
  }

  async function toggleAutoApprove() {
    if (!taskId) return;
    try {
      workbenchActions.receiveTask(await api.setTaskAutoApprove(taskId, !autoApprove));
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, '无法切换自动批准。') });
    }
  }

  async function chooseModel(value: ModelRef) {
    if (!taskId || active || draft.pending) return;

    workbenchActions.updateDraft(taskId, { pending: 'model', error: null });
    try {
      workbenchActions.receiveTask(await api.setTaskModel(taskId, value));
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, '无法切换模型。') });
    } finally {
      workbenchActions.updateDraft(taskId, { pending: null });
    }
  }

  async function submit(action: 'send' | 'cancel' | 'steer') {
    if (!taskId) return;
    if (action === 'send' && !(active ? canSteer : canSend)) return;
    if (action === 'steer' && !canSteer) return;
    if (action === 'cancel' && !canCancel) return;

    const sendingRevision = action === 'send' && !active ? useWorkbench.getState().views[taskId]?.revision : undefined;
    workbenchActions.updateDraft(taskId, {
      pending: action === 'cancel' ? 'cancel' : 'send',
      error: null,
      sendingRevision,
    });
    try {
      if (action === 'send') {
        const result = active ? await api.steerTask(taskId, prompt, 'followUp') : await api.runTask(taskId, prompt);
        workbenchActions.receiveTask(result);
        workbenchActions.updateDraft(taskId, { parts: [] });
        onSent?.();
      } else if (action === 'steer') {
        workbenchActions.receiveTask(await api.steerTask(taskId, prompt, 'steer'));
        workbenchActions.updateDraft(taskId, { parts: [] });
        onSent?.();
      } else {
        await api.cancelTask(taskId);
      }
    } catch (cause) {
      workbenchActions.updateDraft(taskId, {
        error: errorText(cause, action === 'steer' ? '无法插入指令。' : action === 'send' ? '无法发送指令。' : '无法停止任务。'),
      });
    } finally {
      workbenchActions.updateDraft(taskId, { pending: null, sendingRevision: undefined });
    }
  }

  async function compact() {
    if (!taskId || !canCompact) return;
    workbenchActions.updateDraft(taskId, { pending: 'compact', error: null });
    try {
      await api.compactTask(taskId);
    } catch (cause) {
      workbenchActions.updateDraft(taskId, { error: errorText(cause, '无法压缩上下文。') });
    } finally {
      if (useWorkbench.getState().drafts[taskId]?.pending === 'compact') {
        workbenchActions.updateDraft(taskId, { pending: null });
      }
    }
  }

  return (
    <footer className="sticky bottom-0 z-10 shrink-0 px-4 pb-4 sm:px-6 sm:pb-5 relative">
      {above && (
        <div
          aria-hidden={!aboveVisible}
          inert={!aboveVisible}
          className={`pointer-events-none absolute inset-x-0 bottom-full z-20 mb-2 flex justify-center transition-all duration-200 ease-out motion-reduce:transition-none ${
            aboveVisible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-2 scale-95 opacity-0'
          }`}
        >
          <div className={aboveVisible ? 'pointer-events-auto' : undefined}>{above}</div>
        </div>
      )}
      {active && queuedItems.length > 0 && (
        <div className="content-width border-line bg-surface relative z-0 mx-auto -mb-2 max-w-[740px] rounded-t-2xl border border-b-0 px-3 pt-2 pb-3.5">
          <ul aria-label="排队中的指令" className="space-y-px">
            {queuedItems.map((item, index) => (
              <li
                key={`${item.mode}-${index}`}
                className="group/queued text-muted flex items-center gap-2 rounded-lg px-1 py-1 text-[13px]"
              >
                <CornerDownLeft size={13} aria-hidden="true" className="shrink-0 opacity-70" />
                <span className="min-w-0 flex-1 truncate" title={item.text}>
                  {item.text}
                </span>
                {item.mode === 'followUp' ? (
                  <button
                    type="button"
                    aria-label={`插一句：${item.text}`}
                    title="在下一个步骤插入当前轮"
                    onClick={() => {
                      void steerQueued(item.mode, item.text);
                    }}
                    className="text-muted hover:text-ink shrink-0 rounded px-1.5 py-0.5 text-[11px] not-disabled:hover:bg-accent-soft opacity-0 group-focus-within/queued:opacity-100 group-hover/queued:opacity-100 focus-visible:opacity-100 focus-visible:-outline-offset-1"
                  >
                    插一句
                  </button>
                ) : (
                  <span className="text-muted/80 shrink-0 text-[11px] opacity-0 group-focus-within/queued:opacity-100 group-hover/queued:opacity-100">
                    插一句
                  </span>
                )}
                <button
                  type="button"
                  aria-label={`移除这条排队：${item.text}`}
                  title="移除"
                  onClick={() => {
                    void removeQueued(item.mode, item.text);
                  }}
                  className="text-muted not-disabled:hover:text-danger grid size-6 shrink-0 place-items-center rounded opacity-0 group-focus-within/queued:opacity-100 group-hover/queued:opacity-100 focus-visible:opacity-100 focus-visible:-outline-offset-1"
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
        className="content-width border-line bg-canvas focus-within:border-focus/65 focus-within:ring-focus/15 relative z-10 rounded-2xl border shadow-xs focus-within:ring-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit('send');
        }}
      >
        <ComposerInput
          key={taskId}
          api={api}
          taskId={taskId}
          draft={draft}
          disabled={!canEdit}
          canSend={canSend || canSteer}
          onSteerQueued={
            active && !prompt && lastFollowUp
              ? () => {
                  void steerQueued('followUp', lastFollowUp);
                }
              : undefined
          }
        />
        {draft.error && (
          <p role="alert" className="text-danger px-4 pb-2 text-sm wrap-anywhere">
            {draft.error}
          </p>
        )}
        <div className="flex min-h-11 items-center gap-2 px-3 pb-2">
          {canEdit &&
            (hasProviders ? (
              <ModelPicker
                providers={providers}
                value={model}
                label={modelLabel}
                disabled={active || Boolean(draft.pending)}
                onChange={(value) => {
                  void chooseModel(value);
                }}
              />
            ) : (
              <Link to="/settings/providers" className="text-ink hover:bg-accent-soft rounded-md px-2 py-1.5 text-xs font-medium">
                配置模型供应商
              </Link>
            ))}
          {selected && context && (
            <ContextControl
              context={context}
              busy={context.compacting || draft.pending === 'compact'}
              disabled={!canCompact}
              onCompact={() => {
                void compact();
              }}
            />
          )}
          {canEdit && (
            <Button
              htmlType="button"
              variant={autoApprove ? 'accent' : 'ghost'}
              type={autoApprove ? 'warning' : 'primary'}
              size="sm"
              icon={<ShieldCheck />}
              aria-pressed={autoApprove}
              aria-label={autoApprove ? '关闭自动批准改动' : '开启自动批准改动'}
              title={
                autoApprove
                  ? '自动批准已开启：文件写入、编辑、删除和移动不再逐项确认。点击关闭。'
                  : '自动批准改动：文件写入、编辑、删除和移动不再逐项确认。'
              }
              className="rounded-full text-xs"
              onClick={() => {
                void toggleAutoApprove();
              }}
            >
              自动批准
            </Button>
          )}
          {active && !canSteer ? (
            <Button
              htmlType="button"
              variant="outline"
              size="sm"
              icon={<Square className="size-[10px]" fill="currentColor" />}
              aria-label="停止任务"
              title="停止任务"
              className="text-muted ml-auto rounded-full"
              disabled={!canCancel}
              onClick={() => {
                void submit('cancel');
              }}
            />
          ) : (
            <Button
              htmlType="submit"
              size="sm"
              icon={<ArrowUp className="size-[17px]" strokeWidth={2.3} />}
              aria-label={actionLabel}
              title={actionLabel}
              className="ml-auto rounded-full"
              disabled={!canSend}
            />
          )}
        </div>
      </form>
    </footer>
  );
}
