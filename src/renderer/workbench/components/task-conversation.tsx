import * as Collapsible from "@animate-ui/react/primitives/radix-ui/collapsible";
import { ChevronRight, FileDiff } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  Activity,
  Approval,
  WorkbenchApi,
} from "../../../shared/workbench.ts";
import { errorText } from "../../error-text.ts";
import { toolName, toolStatus } from "../constant.ts";
import { useWorkbench, workbenchActions } from "../store.ts";

interface TaskConversationProps {
  api: WorkbenchApi;
  taskId: string;
}

function ToolResult({ item }: { item: Extract<Activity, { role: "tool" }> }) {
  const status = toolStatus[item.status];
  return (
    <li>
      <Collapsible.Root className="overflow-hidden rounded-lg border border-line">
        <Collapsible.Trigger className="group flex min-h-9 w-full items-center gap-2 px-3 text-left text-[13px] hover:bg-surface focus-visible:-outline-offset-2">
          <ChevronRight
            size={14}
            className="shrink-0 text-muted group-data-[state=open]:rotate-90 motion-safe:transition-transform"
          />
          <span className="shrink-0 font-medium">
            {toolName.get(item.name) ?? item.name}
          </span>
          {item.path && (
            <code title={item.path} className="truncate text-xs text-muted">
              {item.path}
            </code>
          )}
          <span className={`ml-auto shrink-0 text-xs ${status.color}`}>
            {status.label}
          </span>
        </Collapsible.Trigger>
        <Collapsible.Content>
          <pre
            tabIndex={0}
            className="max-h-60 overflow-auto border-t border-line bg-surface px-3 py-2.5 text-xs leading-6 whitespace-pre-wrap wrap-anywhere focus-visible:-outline-offset-2"
          >
            {item.text ||
              (item.status === "running" ? "正在执行工具…" : "无工具输出")}
          </pre>
        </Collapsible.Content>
      </Collapsible.Root>
    </li>
  );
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
        <button
          type="button"
          className="button button-secondary"
          disabled={pending}
          onClick={() => {
            void decide(false);
          }}
        >
          拒绝修改
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={pending}
          onClick={() => {
            void decide(true);
          }}
        >
          允许写入
        </button>
      </div>
    </section>
  );
}

export function TaskConversation({ api, taskId }: TaskConversationProps) {
  const task = useWorkbench((state) => state.views[taskId]);
  const viewport = useRef<HTMLDivElement>(null);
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
  }, [task]);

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
            <button
              type="button"
              className="button button-secondary"
              onClick={() => {
                setError(null);
                setAttempt((current) => current + 1);
              }}
            >
              重试
            </button>
          </div>
        )}
        {!task && !error && (
          <p className="my-auto text-center text-sm text-muted" role="status">
            正在读取任务…
          </p>
        )}
        {task && !task.entries.length && !task.approval && !task.error && (
          <div className="my-auto pb-6 text-center">
            <h2 className="text-xl font-semibold tracking-tight">
              {task.status === "running"
                ? "正在准备任务…"
                : "Welcome to Akoder 👋"}
            </h2>
          </div>
        )}
        {task && (
          <>
            {task.entries.length > 0 && (
              <ol
                aria-label="任务对话"
                className="flex flex-col gap-4 sm:gap-5"
              >
                {task.entries.map((item) =>
                  item.role === "tool" ? (
                    <ToolResult key={item.id} item={item} />
                  ) : (
                    <li
                      key={item.id}
                      className={
                        item.role === "user"
                          ? "ml-auto max-w-[88%] rounded-2xl bg-surface px-4 py-2.5"
                          : "min-w-0"
                      }
                    >
                      <p
                        className={
                          item.role === "user"
                            ? "sr-only"
                            : "mb-1 truncate text-xs font-medium text-muted"
                        }
                      >
                        {item.role === "user" ? "你" : item.modelId || "助手"}
                      </p>
                      <p className="text-sm leading-7 whitespace-pre-wrap wrap-anywhere">
                        {item.text || "正在回复…"}
                      </p>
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
    </div>
  );
}
