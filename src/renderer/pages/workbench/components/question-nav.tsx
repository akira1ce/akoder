import * as HoverCard from '@animate-ui/react/primitives/radix-ui/hover-card';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Activity, TaskQuestion, WorkbenchApi } from '@/shared/workbench.ts';
import { useWorkbench, workbenchActions } from '../store.ts';

function userQuestions(entries: readonly Activity[] | undefined): TaskQuestion[] {
  return (entries ?? []).flatMap((entry) => (entry.role === 'user' ? [{ id: entry.id, text: entry.text }] : []));
}

export function QuestionNav({
  api,
  taskId,
  viewport,
  onJumpStart,
}: {
  api: WorkbenchApi;
  taskId: string;
  viewport: RefObject<HTMLElement | null>;
  onJumpStart(): void;
}) {
  const [base, setBase] = useState<TaskQuestion[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const busy = useRef(false);
  const nav = useRef<HTMLElement>(null);
  const previousCount = useRef(0);
  const order = useRef<string[]>([]);
  const status = useWorkbench((state) => state.views[taskId]?.status);
  const historyEntries = useWorkbench((state) => state.histories[taskId]?.page?.entries);
  const liveKey = useWorkbench((state) => JSON.stringify(userQuestions(state.views[taskId]?.entries)));
  const live = useMemo(() => JSON.parse(liveKey) as TaskQuestion[], [liveKey]);

  useEffect(() => {
    let mounted = true;
    void api.getTaskQuestions(taskId).then(
      (questions) => {
        if (mounted) setBase(questions);
      },
      () => {}
    );
    return () => {
      mounted = false;
    };
  }, [api, taskId, status]);

  const questions = useMemo(() => {
    const seen = new Set<string>();
    const result: TaskQuestion[] = [];
    for (const question of [...base, ...userQuestions(historyEntries), ...live]) {
      if (seen.has(question.id)) continue;
      seen.add(question.id);
      result.push(question);
    }
    return result;
  }, [base, historyEntries, live]);

  order.current = questions.map((question) => question.id);
  const questionIds = order.current.join('|');

  useEffect(() => {
    const last = questions.at(-1)?.id ?? null;
    if (previousCount.current > 0 && questions.length > previousCount.current) {
      setActiveId(last);
    } else {
      setActiveId((current) => (current && questions.some((question) => question.id === current) ? current : last));
    }
    previousCount.current = questions.length;
  }, [questions]);

  useEffect(() => {
    const root = viewport.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-question-id]'));
    if (!targets.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const ids = entries
          .filter((entry) => entry.isIntersecting && entry.target instanceof HTMLElement)
          .map((entry) => (entry.target as HTMLElement).dataset.questionId)
          .filter((id): id is string => Boolean(id));
        if (!ids.length) return;
        ids.sort((a, b) => order.current.indexOf(a) - order.current.indexOf(b));
        setActiveId(ids[0]!);
      },
      { root, rootMargin: '-10% 0px -80% 0px' }
    );
    for (const target of targets) observer.observe(target);
    return () => observer.disconnect();
  }, [historyEntries, liveKey, questionIds, taskId, viewport]);

  useEffect(() => {
    if (!activeId) return;
    nav.current?.querySelector<HTMLElement>(`[data-nav-question="${CSS.escape(activeId)}"]`)?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [activeId]);

  async function jumpTo(id: string) {
    if (busy.current) return;
    busy.current = true;
    setBusyId(id);
    setActiveId(id);
    onJumpStart();

    try {
      let page = useWorkbench.getState().histories[taskId]?.page;
      while (page?.before && !page.entries.some((entry) => entry.role === 'user' && entry.id === id)) {
        const before = page.before;
        const older = await api.getTaskHistory(taskId, before);
        workbenchActions.prependHistory(taskId, before, older);
        const next = useWorkbench.getState().histories[taskId]?.page;
        if (!next || next.before === before) break;
        page = next;
      }

      for (let attempt = 0; attempt < 4; attempt++) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        const target = viewport.current?.querySelector<HTMLElement>(`[data-question-id="${CSS.escape(id)}"]`);
        if (!target) continue;
        target.scrollIntoView({
          block: 'start',
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        });
        break;
      }
    } catch {
      // Keep the current position when an older page cannot be read.
    } finally {
      busy.current = false;
      setBusyId(null);
    }
  }

  if (!questions.length) return null;

  // Fade the edge of the rail while there are earlier/later questions, hinting the rail scrolls.
  const activeIndex = questions.findIndex((question) => question.id === activeId);
  const fadeUp = activeIndex > 0;
  const fadeDown = activeIndex >= 0 && activeIndex < questions.length - 1;
  const fade = 32;
  const mask = fadeUp || fadeDown
    ? `linear-gradient(to bottom, ${fadeUp ? 'transparent' : '#000'} 0, #000 ${fadeUp ? `${fade}px` : '0'}, #000 calc(100% - ${fadeDown ? `${fade}px` : '0'}), ${fadeDown ? 'transparent' : '#000'} 100%)`
    : undefined;

  return (
    <nav
      ref={nav}
      aria-label="历史问题"
      style={{ maskImage: mask, WebkitMaskImage: mask }}
      className="absolute top-1/2 left-2 z-20 flex max-h-[50vh] w-8 -translate-y-1/2 [scrollbar-width:none] flex-col items-start gap-0.5 overflow-y-auto px-1 py-2 [&::-webkit-scrollbar]:hidden"
    >
      {questions.map((question) => {
        const active = question.id === activeId;
        return (
          <HoverCard.Root key={question.id} openDelay={120} closeDelay={80}>
            <HoverCard.Trigger asChild>
              <button
                type="button"
                data-nav-question={question.id}
                aria-label={`跳到问题：${question.text}`}
                aria-current={active ? 'true' : undefined}
                disabled={busyId !== null}
                onClick={() => {
                  void jumpTo(question.id);
                }}
                className="group flex h-4 w-7 shrink-0 items-center justify-start rounded focus-visible:-outline-offset-2 disabled:opacity-50"
              >
                <span
                  aria-hidden="true"
                  className={`block h-1 rounded-full transition-all ${
                    active ? 'bg-accent w-4' : 'bg-muted/45 group-hover:bg-muted w-2 group-hover:w-4'
                  }`}
                />
              </button>
            </HoverCard.Trigger>
            <HoverCard.Portal>
              <HoverCard.Content
                side="right"
                align="center"
                sideOffset={8}
                className="border-line bg-canvas z-50 max-h-64 max-w-72 overflow-y-auto overscroll-contain rounded-lg border px-2.5 py-2 text-xs leading-5 wrap-anywhere whitespace-pre-wrap shadow-lg"
              >
                {question.text}
              </HoverCard.Content>
            </HoverCard.Portal>
          </HoverCard.Root>
        );
      })}
    </nav>
  );
}
