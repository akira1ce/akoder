import { FileDiff, LoaderCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Approval, WorkbenchApi } from "../../../shared/workbench.ts";
import { Button } from "../../components/button.tsx";
import { errorText } from "../../error-text.ts";
import { groupToolCalls } from "../conversation.ts";
import { useWorkbench, workbenchActions } from "../store.ts";
import { MarkdownMessage } from "./markdown-message.tsx";
import { ToolCallGroup } from "./tool-call-group.tsx";
import { ChangeDiffPanel, TurnChangesRow, type ChangeDiffHandle } from "./turn-changes.tsx";

interface TaskConversationProps {
  api: WorkbenchApi;
  taskId: string;
}

function ApprovalCard({
  approval,
  api,
  taskId,
}: TaskConversationProps & { approval: Approval }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(approved: boolean) {
    if (pending) return;

    setPending(true);
    setError(null);
    try {
      await api.replyToApproval(taskId, approval.id, approved);
    } catch (cause) {
      setError(errorText(cause, "无法提交确认结果。"));
      setPending(false);
    }
  }

  return (
    <section
      aria-label="确认文件改动"
      className="mt-5 overflow-hidden rounded-lg border border-line bg-canvas"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-3 py-2.5">
        <FileDiff size={17} className="shrink-0 text-warning" />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">确认文件改动</h2>
          <code className="mt-0.5 block text-xs whitespace-pre-wrap text-muted wrap-anywhere">
            {approval.path}
          </code>
        </div>
      </div>
      <pre
        tabIndex={0}
        aria-label="补丁预览"
        className="max-h-72 overflow-auto overscroll-contain bg-surface px-4 py-3 font-mono text-[12px] leading-5 whitespace-pre focus-visible:-outline-offset-3"
      >
        {approval.patch}
      </pre>
      {error && (
        <p role="alert" className="px-4 pt-2 text-sm text-danger wrap-anywhere">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-3 py-2.5">
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            void decide(false);
          }}
        >
          拒绝修改
        </Button>
        <Button
          disabled={pending}
          onClick={() => {
            void decide(true);
          }}
        >
          允许改动
        </Button>
      </div>
    </section>
  );
}

export function TaskConversation({ api, taskId }: TaskConversationProps) {
  const task = useWorkbench((state) => state.views[taskId]);
  const draft = useWorkbench((state) => state.drafts[taskId]);
  const sending = draft?.pending === "send" && task?.revision === draft.sendingRevision;
  const rows = task ? groupToolCalls(task.entries, task.status) : [];
  if (sending) rows.push(
    { id: "sending-prompt", role: "user", text: draft.text.trim() },
    { id: "sending-status", role: "assistant-status", text: "等待模型响应…" },
  );
  const streamingId =
    task?.status === "running" ? task.entries.at(-1)?.id : undefined;
  const viewport = useRef<HTMLDivElement>(null);
  const diffRef = useRef<ChangeDiffHandle>(null);
  const following = useRef(true);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let open = true;
    async function readTask() {
      try {
        const view = await api.getTask(taskId);
        if (open) workbenchActions.receiveTask(view);
      } catch (cause) {
        if (open) setError(errorText(cause, "无法打开任务。"));
      }
    }
    void readTask();
    return () => {
      open = false;
    };
  }, [api, taskId, attempt]);

  useLayoutEffect(() => {
    if (following.current && viewport.current)
      viewport.current.scrollTop = viewport.current.scrollHeight;
  }, [task, sending]);

  return (
    <div
      ref={viewport}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6"
      onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        following.current = scrollHeight - scrollTop - clientHeight < 72;
      }}
    >
      <div className="content-width flex min-h-full flex-col py-5 sm:py-7">
        {error && (
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-danger-soft p-3 text-sm text-danger"
            role="alert"
          >
            <p className="wrap-anywhere">{error}</p>
            <Button
              variant="outline"
              onClick={() => {
                setError(null);
                setAttempt((current) => current + 1);
              }}
            >
              重试
            </Button>
          </div>
        )}
        {!task && !error && (
          <p className="my-auto text-center text-sm text-muted" role="status">
            正在读取任务…
          </p>
        )}
        {task && !rows.length && !task.approval && !task.error && (
          <div className="my-auto pb-6 text-center">
            <h2 className="text-xl font-semibold tracking-tight">
              Welcome to Akoder 👋
            </h2>
          </div>
        )}
        {task && (
          <>
            {rows.length > 0 && (
              <ol
                aria-label="任务对话"
                className="flex flex-col gap-4 sm:gap-5"
              >
                {rows.map((item) =>
                  item.role === "tools" ? (
                    <ToolCallGroup key={item.id} group={item} />
                  ) : item.role === "changes" ? (
                    <TurnChangesRow key={item.id} changes={item} onOpen={() => diffRef.current?.handleOpen(item)} />
                  ) : item.role === "assistant-status" ? (
                    <li key={item.id} role="status" className="flex items-center gap-2 text-sm text-muted">
                      <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden="true" />
                      {item.text}
                    </li>
                  ) : (
                    <li
                      key={item.id}
                      className={
                        item.role === "user"
                          ? "ml-auto min-w-0 max-w-[88%] rounded-2xl bg-surface px-4 py-2.5"
                          : "min-w-0"
                      }
                    >
                      <MarkdownMessage
                        text={item.text}
                        streaming={
                          item.role === "assistant" && item.id === streamingId
                        }
                      />
                    </li>
                  ),
                )}
              </ol>
            )}
            {task.approval && (
              <ApprovalCard
                key={task.approval.id}
                approval={task.approval}
                api={api}
                taskId={taskId}
              />
            )}
            {task.error && (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-line bg-danger-soft p-3 text-sm leading-6 text-danger wrap-anywhere"
              >
                {task.error}
              </p>
            )}
          </>
        )}
      </div>
      <ChangeDiffPanel api={api} taskId={taskId} ref={diffRef} />
    </div>
  );
}
