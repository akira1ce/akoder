import * as HoverCard from '@animate-ui/react/primitives/radix-ui/hover-card';
import { Check, Copy, FileDiff, GitBranch, LoaderCircle, Terminal } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Approval, TurnChanges, TurnUsage, WorkbenchApi } from '@/shared/workbench.ts';
import { Button } from '@render/components/button.tsx';
import { errorText } from '@render/error-text.ts';
import { composerPrompt } from '../utils/composer-content.ts';
import { groupConversation } from '../utils/conversation.ts';
import { useWorkbench, workbenchActions } from '../store.ts';
import type { ConversationRow } from '../types.ts';
import { MarkdownMessage } from './markdown-message.tsx';
import { PatchView } from './patch-view.tsx';
import { ToolCallGroup } from './tool-call-group.tsx';
import { TurnChangesRow } from './turn-changes.tsx';

interface TaskConversationProps {
  api: WorkbenchApi;
  taskId: string;
}

function clock(at: number | undefined) {
  if (!at) return null;
  const date = new Date(at);
  const time = date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  // Same-day messages stay terse; older ones carry the date they were sent.
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })} ${time}`;
}

async function copyMessage(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
}

/**
 * A turn's provider spend. The three numbers stay inline so the cost of a tool loop is
 * visible without opening anything; the card breaks it down by role.
 */
function UsageNote({ usage }: { usage: TurnUsage }) {
  const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
  const tokens = (value: number) => compact.format(value).toLowerCase();
  const money = (value: number) => `$${value < 0.1 ? value.toFixed(3) : value.toFixed(2)}`;
  const billed = usage.input + usage.cacheRead + usage.cacheWrite;
  const hit = billed > 0 ? Math.round((usage.cacheRead / billed) * 100) : 0;
  // A provider that never reports cache tokens should not look like a 0% hit rate.
  const cached = usage.cacheRead + usage.cacheWrite > 0;
  const total = billed + usage.output;
  const rows: [string, string][] = [
    ['请求', `${usage.requests} 次`],
    ['未缓存输入', tokens(usage.input)],
    ...(cached ? ([['缓存读', tokens(usage.cacheRead)]] as [string, string][]) : []),
    ...(usage.cacheWrite > 0 ? ([['缓存写', tokens(usage.cacheWrite)]] as [string, string][]) : []),
    ['输出', tokens(usage.output)],
    ['合计', `${tokens(total)}${cached ? ` · 命中 ${hit}%` : ''}`],
    ...(usage.cost > 0 ? ([['费用', money(usage.cost)]] as [string, string][]) : []),
  ];
  return (
    <HoverCard.Root openDelay={120} closeDelay={80}>
      <HoverCard.Trigger asChild>
        <button
          type="button"
          className="hover:text-ink rounded tabular-nums focus-visible:-outline-offset-2"
          aria-label={`本轮 ${usage.requests} 次请求，共 ${total} tokens${cached ? `，缓存命中 ${hit}%` : ''}`}
        >
          {tokens(total)} token{cached && ` · 缓存 ${hit}%`}
          {usage.cost > 0 && ` · ${money(usage.cost)}`}
        </button>
      </HoverCard.Trigger>
      <HoverCard.Portal>
        <HoverCard.Content
          side="top"
          align="start"
          sideOffset={6}
          aria-label="本轮用量明细"
          className="border-line bg-canvas z-50 w-54 rounded-lg border p-2.5 text-[11px] shadow-lg"
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="text-right tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </HoverCard.Content>
      </HoverCard.Portal>
    </HoverCard.Root>
  );
}

/**
 * The copy button stays visible on replies and hovers on user messages; the time always hovers.
 * Replies read branch → copy → usage → time, user messages time → copy.
 */
function MessageMeta({
  text,
  at,
  usage,
  persistent = false,
  timeFirst = false,
  entryId,
  onFork,
  canFork = true,
}: {
  text: string;
  at?: number;
  /** Present on the reply that closes a turn. */
  usage?: TurnUsage;
  persistent?: boolean;
  timeFirst?: boolean;
  entryId?: string;
  onFork?: (entryId: string) => Promise<void>;
  canFork?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [forking, setForking] = useState(false);
  const [forkError, setForkError] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  const hover = 'opacity-0 group-hover/message:opacity-100 group-focus-within/message:opacity-100 focus-visible:opacity-100';
  const copy = (
    <button
      key="copy"
      type="button"
      aria-label={copied ? '已复制' : '复制消息'}
      title={copied ? '已复制' : '复制消息'}
      onClick={() => {
        void copyMessage(text).then(
          () => setCopied(true),
          () => {}
        );
      }}
      className={`hover:bg-accent-soft hover:text-ink grid size-5 place-items-center rounded focus-visible:-outline-offset-1 ${persistent ? '' : hover}`}
    >
      {copied ? <Check size={12} aria-hidden="true" className="text-positive" /> : <Copy size={12} aria-hidden="true" />}
    </button>
  );
  const fork =
    entryId && onFork ? (
      <button
        key="fork"
        type="button"
        aria-label={forking ? '正在创建分支' : '从这里开新分支'}
        title={forking ? '正在创建分支…' : '从这里开新分支'}
        disabled={forking || !canFork}
        onClick={() => {
          setForking(true);
          setForkError(null);
          void onFork(entryId)
            .catch((cause) => setForkError(cause instanceof Error ? cause.message : String(cause)))
            .finally(() => setForking(false));
        }}
        className="hover:bg-accent-soft hover:text-ink grid size-5 place-items-center rounded focus-visible:-outline-offset-1 disabled:opacity-50"
      >
        {forking ? <LoaderCircle size={12} aria-hidden="true" className="animate-spin" /> : <GitBranch size={12} aria-hidden="true" />}
      </button>
    ) : null;
  const time = clock(at) ? (
    <time key="time" dateTime={at ? new Date(at).toISOString() : undefined} className={`tabular-nums ${hover}`}>
      {clock(at)}
    </time>
  ) : null;
  return (
    <div className="text-muted mt-1 flex items-center gap-1.5 text-[11px]">
      {/* Usage sits before the hover-revealed time so nothing shifts when the time appears. */}
      {timeFirst ? [time, copy] : [fork, copy, usage && <UsageNote key="usage" usage={usage} />, time]}
      {forkError && (
        <span role="alert" className="text-danger text-[11px]">
          {forkError}
        </span>
      )}
    </div>
  );
}

function ApprovalCard({ approval, api, taskId }: TaskConversationProps & { approval: Approval }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Approval blocks the turn, so the decision belongs on the keyboard too.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (pending || event.defaultPrevented) return;
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        void decide(true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        void decide(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending]);

  async function decide(approved: boolean) {
    if (pending) return;

    setPending(true);
    setError(null);
    try {
      await api.replyToApproval(taskId, approval.id, approved);
    } catch (cause) {
      setError(errorText(cause, '无法提交确认结果。'));
      setPending(false);
    }
  }

  const command = approval.kind === 'command';

  return (
    <section
      aria-label={command ? '确认运行命令' : '确认文件改动'}
      className="border-line bg-canvas mt-5 overflow-hidden rounded-lg border"
    >
      <div className="border-line flex items-center gap-2.5 border-b px-3 py-2.5">
        {command ? (
          <Terminal size={17} className="text-warning shrink-0" aria-hidden="true" />
        ) : (
          <FileDiff size={17} className="text-warning shrink-0" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{command ? '确认运行命令' : '确认文件改动'}</h2>
          {command ? (
            <p className="text-muted mt-0.5 text-xs">将在真实 shell 中执行，不受沙箱限制</p>
          ) : (
            <code className="text-muted mt-0.5 block text-xs wrap-anywhere whitespace-pre-wrap">{approval.path}</code>
          )}
        </div>
      </div>
      {command ? (
        <>
          <pre
            tabIndex={0}
            aria-label="命令"
            className="bg-surface max-h-72 overflow-auto px-3 py-2.5 font-mono text-[12px] leading-5 whitespace-pre-wrap wrap-anywhere focus-visible:-outline-offset-2"
          >
            {approval.path}
          </pre>
          <p className="text-warning px-3 py-2.5 text-xs leading-5">
            这条命令可以写入工作区、访问网络和执行任意操作，不是只读沙箱。确认命令内容后再允许。
          </p>
        </>
      ) : (
        <PatchView patch={approval.patch} path={approval.path} className="bg-surface text-[12px]" />
      )}
      {error && (
        <p role="alert" className="text-danger px-4 pt-2 text-sm wrap-anywhere">
          {error}
        </p>
      )}
      <div className="border-line flex flex-wrap justify-end gap-2 border-t px-3 py-2.5">
        <Button
          variant="outline"
          disabled={pending}
          title={command ? '拒绝运行（Esc）' : '拒绝修改（Esc）'}
          onClick={() => {
            void decide(false);
          }}
        >
          {command ? '拒绝运行' : '拒绝修改'}
          <kbd className="text-muted text-xs font-normal">Esc</kbd>
        </Button>
        <Button
          disabled={pending}
          title={command ? '允许运行（⌘/Ctrl + Enter）' : '允许改动（⌘/Ctrl + Enter）'}
          onClick={() => {
            void decide(true);
          }}
        >
          {command ? '允许执行' : '允许改动'}
          <kbd className="text-xs font-normal opacity-70">⌘⏎</kbd>
        </Button>
      </div>
    </section>
  );
}

const suggestions = ['先读一遍这个仓库，告诉我它是做什么的', '跑一下测试，把失败的修好', '这个项目有哪些编码约定？'];

export function TaskConversation({
  api,
  taskId,
  viewport,
  onContentChange,
  onOpenChanges,
}: TaskConversationProps & {
  viewport: RefObject<HTMLElement | null>;
  onContentChange(): void;
  onOpenChanges(changes: TurnChanges): void;
}) {
  const task = useWorkbench((state) => state.views[taskId]);
  const workspaceName = useWorkbench((state) => state.workspaces.find((item) => item.path === state.views[taskId]?.workspace)?.name);
  const history = useWorkbench((state) => state.histories[taskId]?.page);
  const draft = useWorkbench((state) => state.drafts[taskId]);
  const sending = draft?.pending === 'send' && task?.revision === draft.sendingRevision;
  const active = task?.status === 'running' || task?.status === 'waiting';
  const rows = groupConversation(
    [
      ...(active ? (task?.entries ?? []) : []),
      ...(sending
        ? [
            { id: 'sending-prompt', role: 'user' as const, text: composerPrompt(draft.parts) },
            { id: 'sending-status', role: 'assistant-status' as const, text: '等待模型响应…' },
          ]
        : []),
    ],
    task?.status ?? 'idle'
  );
  const streamingId = task?.status === 'running' ? 'streaming' : undefined;
  const list = useRef<HTMLOListElement>(null);
  const loadBoundary = useRef<HTMLDivElement>(null);
  const olderRequest = useRef<symbol | null>(null);
  const scrollAnchor = useRef<{ row: Element; top: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [continueError, setContinueError] = useState<string | null>(null);
  const [olderError, setOlderError] = useState<string | null>(null);
  const before = history?.before;

  const forkMessage = useCallback(
    async (entryId: string) => {
      if (active) throw new Error('任务运行期间无法创建分支。');
      const forked = await api.forkTask(taskId, entryId);
      workbenchActions.receiveTask(forked);
      workbenchActions.select({ kind: 'session', id: forked.id });
    },
    [active, api, taskId]
  );

  const renderRow = useCallback(
    (item: ConversationRow, streamingId?: string) => {
      if (item.role === 'reply') {
        return (
          <li key={item.id} className="group/message min-w-0">
            <div className="flex min-w-0 flex-col gap-3">
              {item.parts.map((part) => {
                if (part.role === 'tools') {
                  return (
                    <ol key={part.id} className="min-w-0">
                      <ToolCallGroup group={part} />
                    </ol>
                  );
                }
                if (part.role === 'assistant-status') {
                  return (
                    <div key={part.id} role="status" className="text-muted flex items-center gap-2 text-sm">
                      <LoaderCircle size={15} className="motion-safe:animate-spin" aria-hidden="true" />
                      {part.text}
                    </div>
                  );
                }
                return <MarkdownMessage key={part.id} text={part.text} streaming={part.id === streamingId} />;
              })}
            </div>
            {item.text && (
              <MessageMeta
                text={item.text}
                at={item.at}
                usage={item.usage}
                persistent
                entryId={item.entryId}
                onFork={forkMessage}
                canFork={!active && Boolean(item.entryId)}
              />
            )}
          </li>
        );
      }
      if (item.role === 'changes') {
        return <TurnChangesRow key={item.id} changes={item} onOpen={() => onOpenChanges(item)} />;
      }
      if (item.role === 'user') {
        return (
          <li
            key={item.id}
            data-question-id={item.id}
            className="group/message scroll-mt-[calc(var(--app-bar-height)+1rem)] flex min-w-0 flex-col items-end"
          >
            <div className="bg-surface ml-auto max-h-80 max-w-[88%] min-w-0 overflow-auto rounded-2xl px-4 py-2.5 text-sm leading-7 wrap-anywhere whitespace-pre-wrap">
              {item.text}
            </div>
            <MessageMeta text={item.text} at={item.at} timeFirst />
          </li>
        );
      }
      return null;
    },
    [onOpenChanges, forkMessage, active, streamingId]
  );
  const historyRows = useMemo(
    () => groupConversation(history?.entries ?? [], 'idle').map((item) => renderRow(item)),
    [history?.entries, renderRow]
  );
  const hasRows = historyRows.length + rows.length > 0;

  useEffect(() => {
    if (useWorkbench.getState().histories[taskId]?.page) return;
    let open = true;
    workbenchActions.beginHistory(taskId);
    async function readTask() {
      try {
        const { history, ...view } = await api.getTask(taskId);
        if (open) workbenchActions.receiveTask(view, history);
      } catch (cause) {
        if (open) setError(errorText(cause, '无法打开任务。'));
      }
    }
    void readTask();
    return () => {
      open = false;
    };
  }, [api, taskId, attempt]);

  const loadOlder = useCallback(async () => {
    if (!before || olderRequest.current) return;
    const request = Symbol();
    olderRequest.current = request;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await api.getTaskHistory(taskId, before);
      if (olderRequest.current !== request || useWorkbench.getState().histories[taskId]?.page?.before !== before) return;

      const element = viewport.current;
      if (element && list.current) {
        const viewportTop = element.getBoundingClientRect().top;
        const row = Array.from(list.current.children).find((item) => item.getBoundingClientRect().bottom > viewportTop);
        if (row) scrollAnchor.current = { row, top: row.getBoundingClientRect().top };
      }
      workbenchActions.prependHistory(taskId, before, page);
    } catch (cause) {
      if (olderRequest.current === request) setOlderError(errorText(cause, '无法读取更早的消息。'));
    } finally {
      if (olderRequest.current === request) {
        olderRequest.current = null;
        setLoadingOlder(false);
      }
    }
  }, [api, before, taskId, viewport]);

  useEffect(
    () => () => {
      olderRequest.current = null;
    },
    []
  );

  const continueTurn = useCallback(async () => {
    if (continuing) return;
    setContinuing(true);
    setContinueError(null);
    try {
      workbenchActions.receiveTask(await api.runTask(taskId, '继续'));
    } catch (cause) {
      setContinueError(errorText(cause, '无法继续。'));
    } finally {
      setContinuing(false);
    }
  }, [api, continuing, taskId]);

  useEffect(() => {
    const root = viewport.current;
    const boundary = loadBoundary.current;
    if (!before || !root || !boundary || olderError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadOlder();
      },
      { root, rootMargin: '128px 0px 0px' }
    );
    observer.observe(boundary);
    return () => observer.disconnect();
  }, [before, loadOlder, olderError, viewport]);

  useLayoutEffect(() => {
    const anchor = scrollAnchor.current;
    scrollAnchor.current = null;
    const element = viewport.current;
    if (anchor?.row.isConnected && element) {
      element.scrollTop += anchor.row.getBoundingClientRect().top - anchor.top;
    } else {
      onContentChange();
    }
  }, [history?.entries, onContentChange, task, sending, viewport]);

  return (
    <div className="flex min-w-0 flex-1 flex-col px-4 sm:px-6">
      <div className="content-width flex flex-1 flex-col py-5 sm:py-7">
        {error && (
          <div
            className="border-line bg-danger-soft text-danger mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm"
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
        {!history && !error && (
          <p className="text-muted my-auto text-center text-sm" role="status">
            正在读取任务…
          </p>
        )}
        {task && history && !hasRows && !task.approval && !task.error && (
          <div className="my-auto pb-6">
            <div className="mx-auto max-w-lg text-center">
              <h2 className="text-xl font-semibold tracking-tight">👋 想做点什么？</h2>
              <p className="text-muted mt-1.5 text-sm leading-6">
                {workspaceName ? `${workspaceName} · ` : ''}描述任务，或用 <kbd className="font-sans">@</kbd> 引用文件。改动会先给你看补丁。
              </p>
            </div>
            <ul aria-label="示例指令" className="mx-auto mt-5 flex w-full max-w-xl flex-wrap justify-center gap-2">
              {suggestions.map((suggestion) => (
                <li key={suggestion}>
                  <button
                    type="button"
                    onClick={() => {
                      workbenchActions.updateDraft(taskId, { parts: [suggestion], error: null });
                      requestAnimationFrame(() => {
                        const editor = document.querySelector<HTMLElement>('[aria-label="输入任务指令"]');
                        editor?.focus();
                      });
                    }}
                    className="border-line text-muted hover:border-line hover:bg-surface hover:text-ink rounded-full border px-3 py-1.5 text-[13px] focus-visible:-outline-offset-2"
                  >
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {task && (
          <>
            {before && (
              <div ref={loadBoundary} className="mb-4 flex flex-wrap items-center justify-center gap-2">
                {olderError && (
                  <p role="alert" className="text-danger text-sm">
                    {olderError}
                  </p>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={loadingOlder}
                  onClick={() => {
                    void loadOlder();
                  }}
                >
                  {loadingOlder ? '正在加载…' : olderError ? '重试加载' : '加载更早消息'}
                </Button>
              </div>
            )}
            {hasRows && (
              <ol ref={list} aria-label="任务对话" className="flex flex-col gap-4 sm:gap-5">
                {historyRows.concat(rows.map((item) => renderRow(item, streamingId)))}
              </ol>
            )}
            {task.truncated && !active && (
              <section aria-label="本轮输出被截断" className="border-line bg-warning/10 mt-4 rounded-xl border p-3 text-sm leading-6">
                <p className="wrap-anywhere">
                  本轮触发了模型的输出上限
                  {task.context ? `（${task.context.maxTokens.toLocaleString()} tokens）` : ''}
                  ，回答被截断。可以让模型继续；如果反复出现，说明这个模型的输出预算被设小了。
                </p>
                {continueError && (
                  <p role="alert" className="text-danger mt-2 wrap-anywhere">
                    {continueError}
                  </p>
                )}
                <div className="mt-2 flex justify-end">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={continuing}
                    onClick={() => {
                      void continueTurn();
                    }}
                  >
                    {continuing ? '继续中…' : '继续'}
                  </Button>
                </div>
              </section>
            )}
            {task.approval && <ApprovalCard key={task.approval.id} approval={task.approval} api={api} taskId={taskId} />}
            {task.error && (
              <p role="alert" className="border-line bg-danger-soft text-danger mt-4 rounded-xl border p-3 text-sm leading-6 wrap-anywhere">
                {task.error}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
