import { ArrowDown, FolderPlus, PanelLeftOpen, PanelRight, Plus } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { TurnChanges, WorkbenchApi } from '@/shared/workbench.ts';
import { Button } from '@render/components/button.tsx';
import { errorText } from '@render/error-text.ts';
import { Composer } from './components/composer.tsx';
import { TaskConversation } from './components/task-conversation.tsx';
import { TaskNotices } from './components/task-notices.tsx';
import { CommandPalette, type PaletteCommand } from './components/command-palette.tsx';
import { PanelPicker, type PanelTool } from './components/panel-tools.tsx';
import { PanelTabs, type PanelTab } from './components/panel-tabs.tsx';
import { QuestionNav } from './components/question-nav.tsx';
import { TerminalPanel } from './components/terminal-panel.tsx';
import { ChangesPanel, DiffDivider } from './components/turn-changes.tsx';
import { WorkbenchHeader } from './components/workbench-header.tsx';
import { WorkspaceSidebar, type WorkspaceSidebarHandle } from './components/workspace-sidebar.tsx';
import { latestTurnChanges } from './utils/conversation.ts';
import { nextFollowState } from './utils/scroll-follow.ts';
import { setProviders, useSettings } from '@render/pages/settings/store.ts';
import { useWorkbench, workbenchActions } from './store.ts';

const sidebarWidthKey = 'akoder:sidebar-width';
const sidebarOpenKey = 'akoder:sidebar-open';

function storedNumber(key: string, fallback: number) {
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) && value >= 180 && value <= 420 ? value : fallback;
}

function storedFlag(key: string, fallback: boolean) {
  const value = localStorage.getItem(key);
  return value === null ? fallback : value === '1';
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // A blocked storage only loses the remembered layout.
  }
}

const minSidebar = 180;
const maxSidebar = 420;

/** The changes view is a singleton: its tab exists once, however often it is opened. */
const changesTab: PanelTab = { id: 'changes', tool: 'changes', title: '变更' };

interface PanelState {
  tabs: PanelTab[];
  active: string | null;
  open: boolean;
}

/** Panel state belongs to a session: a terminal opened in one must not follow you into another. */
const emptyPanel: PanelState = { tabs: [], active: null, open: false };

/** Numbers count up inside a session and start over once it has no terminal left. */
function nextTerminalNumber(tabs: readonly PanelTab[]) {
  let highest = 0;
  for (const tab of tabs) {
    const number = Number(/^terminal-(\d+)$/.exec(tab.id)?.[1] ?? 0);
    if (number > highest) highest = number;
  }
  return highest + 1;
}

export function WorkbenchPage({ api }: { api: WorkbenchApi }) {
  const [pending, setPending] = useState<'workspace' | 'session' | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [diff, setDiff] = useState<{ taskId: string; historical?: TurnChanges } | null>(null);
  const [diffSize, setDiffSize] = useState(48);
  const [panels, setPanels] = useState<Record<string, PanelState>>({});
  const [sidebarWidth, setSidebarWidth] = useState(storedNumber(sidebarWidthKey, 220));
  const [sidebarOpen, setSidebarOpen] = useState(() => storedFlag(sidebarOpenKey, true));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const navigate = useNavigate();
  const diffButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<WorkspaceSidebarHandle>(null);
  const viewport = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  /** The end of the conversation is on screen, so new content may scroll itself in. */
  const following = useRef(true);
  const showJumpRef = useRef(false);
  const scrollFrame = useRef<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  const selection = useWorkbench((state) => state.selection);
  const taskId = selection?.kind === 'session' ? selection.id : null;
  const panel = (taskId ? panels[taskId] : undefined) ?? emptyPanel;
  const { tabs, active: activeTab, open: panelOpen } = panel;
  /** Every write goes to the session that is showing, so panels never leak between sessions. */
  const editPanel = useCallback(
    (change: (panel: PanelState) => PanelState) => {
      if (!taskId) return;
      setPanels((current) => {
        const previous = current[taskId] ?? emptyPanel;
        const next = change(previous);
        return next === previous ? current : { ...current, [taskId]: next };
      });
    },
    [taskId]
  );
  const task = useWorkbench((state) => state.tasks.find((item) => item.id === taskId));
  const approval = useWorkbench((state) => (taskId ? state.views[taskId]?.approval : undefined));
  const allTasks = useWorkbench((state) => state.tasks);
  const history = useWorkbench((state) => (taskId ? state.histories[taskId]?.page : undefined));
  const latest = history && latestTurnChanges(history.entries);
  const openDiff = diff?.taskId === taskId ? diff : null;
  const panelVisible = Boolean(taskId) && panelOpen;
  const activeEntry = panelVisible ? tabs.find((tab) => tab.id === activeTab) : undefined;

  /** Opens the tool in a new tab — a fresh shell for a terminal, the existing tab for changes. */
  function openTool(tool: PanelTool['id']) {
    editPanel((panel) => {
      if (tool === 'changes') {
        const tabs = panel.tabs.some((tab) => tab.id === changesTab.id) ? panel.tabs : [...panel.tabs, changesTab];
        return { tabs, active: changesTab.id, open: true };
      }
      const number = nextTerminalNumber(panel.tabs);
      const id = `terminal-${number}`;
      return { tabs: [...panel.tabs, { id, tool: 'terminal', title: `终端 ${number}` }], active: id, open: true };
    });
  }

  function closeTab(id: string) {
    editPanel((panel) => {
      const index = panel.tabs.findIndex((tab) => tab.id === id);
      if (index < 0) return panel;
      const tabs = panel.tabs.filter((tab) => tab.id !== id);
      // Closing the visible tab falls back to its left neighbour, then to the picker.
      const active = panel.active === id ? (tabs[Math.min(index, tabs.length) - 1]?.id ?? null) : panel.active;
      // Nothing left to show: collapse rather than leave an empty picker behind.
      return { tabs, active, open: tabs.length > 0 && panel.open };
    });
    setDiff(null);
    // The one closing now was the last: hand focus back to the panel button that just lost its job.
    if (tabs.length === 1 && tabs[0].id === id) diffButton.current?.focus();
  }

  function moveTab(id: string, index: number) {
    editPanel((panel) => {
      const from = panel.tabs.findIndex((tab) => tab.id === id);
      if (from < 0 || from === index) return panel;
      const tabs = [...panel.tabs];
      const [tab] = tabs.splice(from, 1);
      tabs.splice(Math.max(0, Math.min(tabs.length, index)), 0, tab);
      return { ...panel, tabs };
    });
  }
  const busy = task?.status === 'running' || task?.status === 'waiting';
  const workspacePath = selection?.kind === 'workspace' ? selection.path : task?.workspace;
  const workspace = useWorkbench((state) => state.workspaces.find((item) => item.path === workspacePath));

  const openTurnChanges = useCallback(
    (changes: TurnChanges) => {
      editPanel((panel) => ({
        tabs: panel.tabs.some((tab) => tab.id === changesTab.id) ? panel.tabs : [...panel.tabs, changesTab],
        active: changesTab.id,
        open: true,
      }));
      // A past turn is passed explicitly; the latest one is read from the history.
      setDiff(taskId && changes.id !== latest?.id ? { taskId, historical: changes } : null);
    },
    [editPanel, taskId, latest?.id]
  );

  function pickTool(next: PanelTool) {
    setDiff(null);
    openTool(next.id);
  }

  /** The header button toggles the panel; opening it keeps the tab that was showing, empty at first. */
  function togglePanel() {
    if (panelOpen) {
      editPanel((panel) => ({ ...panel, open: false }));
      diffButton.current?.focus();
    } else {
      editPanel((panel) => ({ ...panel, open: true }));
    }
  }

  const scrollToLatest = useCallback(() => {
    if (!following.current || scrollFrame.current !== null) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      const element = viewport.current;
      if (!element || !following.current) return;
      element.scrollTop = element.scrollHeight;
    });
  }, []);

  const resumeFollowing = useCallback(() => {
    following.current = true;
    if (scrollFrame.current !== null) {
      cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
    }
    if (showJumpRef.current) {
      showJumpRef.current = false;
      setShowJump(false);
    }
    scrollToLatest();
  }, [scrollToLatest]);

  const jumpToBottom = useCallback(() => {
    const element = viewport.current;
    if (!element) return;
    following.current = true;
    if (scrollFrame.current !== null) {
      cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = null;
    }
    if (showJumpRef.current) {
      showJumpRef.current = false;
      setShowJump(false);
    }
    element.scrollTo({
      top: element.scrollHeight,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, []);

  const cancelFollowing = useCallback(() => {
    following.current = false;
  }, []);

  useEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const onScroll = () => {
      const next = nextFollowState(following.current, root.scrollHeight - root.scrollTop - root.clientHeight);
      if (next === following.current) return;
      following.current = next;
      const jump = !next;
      if (showJumpRef.current !== jump) {
        showJumpRef.current = jump;
        setShowJump(jump);
      }
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => root.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const element = content.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => scrollToLatest());
    observer.observe(element);
    return () => observer.disconnect();
  }, [scrollToLatest]);

  useEffect(
    () => () => {
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    },
    []
  );

  useEffect(() => {
    remember(sidebarWidthKey, String(sidebarWidth));
  }, [sidebarWidth]);

  useEffect(() => {
    remember(sidebarOpenKey, sidebarOpen ? '1' : '0');
  }, [sidebarOpen]);

  // ⌘B toggles the sidebar, ⌘L the right panel, ⌘, opens settings, Esc stops the running task.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        // Dialogs, the palette and an approval card use Escape themselves.
        if (event.defaultPrevented || paletteOpen || diff || approval || !taskId || !busy) return;
        event.preventDefault();
        void api.cancelTask(taskId).catch(() => {});
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (key === 'b') {
        event.preventDefault();
        setSidebarOpen((open) => !open);
      } else if (key === 'l' && taskId) {
        event.preventDefault();
        togglePanel();
      } else if (key === ',') {
        event.preventDefault();
        navigate('/settings');
      } else if (key === 'd' && event.shiftKey && taskId) {
        event.preventDefault();
        openTool('changes');
      } else if (key === 't' && event.shiftKey && taskId) {
        event.preventDefault();
        openTool('terminal');
      } else if (key === 'n' && workspacePath) {
        event.preventDefault();
        void createTask(workspacePath);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate, panelOpen, pending, taskId, activeTab, workspacePath, paletteOpen, diff, approval, busy, api]);

  useLayoutEffect(() => {
    following.current = true;
    if (showJumpRef.current) {
      showJumpRef.current = false;
      setShowJump(false);
    }
    if (taskId) scrollToLatest();
  }, [taskId, scrollToLatest]);

  useLayoutEffect(() => {
    scrollToLatest();
  }, [panelOpen, diffSize, scrollToLatest]);

  // A Vibe Island jump rule (or a notification) asks for one session by URL.
  useEffect(() => {
    function show(id: string) {
      setDiff(null);
      workbenchActions.select({ kind: 'session', id });
    }
    const unsubscribe = api.onFocusTask(show);
    void api.consumeFocusRequest().then((id) => {
      if (id) show(id);
    });
    return unsubscribe;
  }, [api]);

  async function addWorkspace() {
    if (pending) return;

    setPending('workspace');
    setCreateError(null);
    try {
      const added = await api.addWorkspace();
      if (!added) return;
      setDiff(null);
      workbenchActions.receiveWorkspace(added);
      const session = useWorkbench.getState().tasks.find((item) => item.workspace === added.path);
      workbenchActions.select(session ? { kind: 'session', id: session.id } : { kind: 'workspace', path: added.path });
      sidebar.current?.reveal(added.path);
    } catch (cause) {
      setCreateError(errorText(cause, '无法添加工作区。'));
    } finally {
      setPending(null);
    }
  }

  async function createTask(path: string) {
    if (pending) return;

    setPending('session');
    setCreateError(null);
    try {
      const view = await api.createTask(path);
      setDiff(null);
      workbenchActions.receiveTask(view);
      workbenchActions.select({ kind: 'session', id: view.id });
      sidebar.current?.reveal(path);
      requestAnimationFrame(() => {
        document.querySelector<HTMLElement>('[aria-label="输入任务指令"]')?.focus();
      });
    } catch (cause) {
      setCreateError(errorText(cause, '无法新建会话。'));
    } finally {
      setPending(null);
    }
  }

  const providers = useSettings((state) => state.providers);
  const taskView = useWorkbench((state) => (taskId ? state.views[taskId] : undefined));
  const context = taskView?.context ?? null;

  function switchModel(providerId: string, modelId: string) {
    if (!taskId) return;
    void api.setTaskModel(taskId, { providerId, modelId }).then(workbenchActions.receiveTask, () => {});
  }

  const paletteCommands: PaletteCommand[] = [
    {
      id: 'add-workspace',
      label: '添加工作区',
      disabled: pending !== null,
      run: () => {
        void addWorkspace();
      },
    },
    {
      id: 'new-session',
      label: '新建会话',
      hint: '⌘N',
      disabled: !workspacePath || pending !== null,
      run: () => {
        if (workspacePath) void createTask(workspacePath);
      },
    },
    {
      id: 'toggle-sidebar',
      label: sidebarOpen ? '收起侧边栏' : '展开侧边栏',
      hint: '⌘B',
      run: () => setSidebarOpen(!sidebarOpen),
    },
    {
      id: 'toggle-panel',
      label: panelOpen ? '收起右侧面板' : '展开右侧面板',
      hint: '⌘L',
      disabled: !taskId,
      run: togglePanel,
    },
    { id: 'settings', label: '打开设置', hint: '⌘,', run: () => navigate('/settings') },
    ...(taskId
      ? [
          { id: 'changes', label: '打开变更面板', hint: '⇧⌘D', run: () => openTool('changes') },
          { id: 'terminal', label: '新建终端', hint: '⇧⌘T', run: () => openTool('terminal') },
          {
            id: 'compact',
            label: '压缩上下文',
            hint: context?.tokens ? `≈${context.tokens}` : undefined,
            disabled: !context || (context.tokens ?? 0) === 0 || busy,
            run: () => {
              void api.compactTask(taskId).catch(() => {});
            },
          },
          ...providers
            .filter((provider) => provider.configured)
            .flatMap((provider) =>
              provider.models.map((model) => ({
                id: `model:${provider.id}:${model.id}`,
                label: `切换模型：${model.name} · ${provider.name}`,
                disabled: busy,
                run: () => switchModel(provider.id, model.id),
              }))
            ),
        ]
      : []),
  ];

  const paletteSessions = useWorkbench((state) => state.tasks).map((item) => {
    const name = useWorkbench.getState().workspaces.find((workspace) => workspace.path === item.workspace)?.name;
    return { id: item.id, label: item.title, workspace: name ?? item.workspace };
  });

  const panelHeader = tabs.length > 0 && (
    <header
      className="border-line flex shrink-0 items-center gap-x-3 border-b px-3 [-webkit-app-region:drag]"
      // Exactly the height of the workbench header beside it.
      style={{ height: 'var(--app-bar-height)' }}
    >
      <PanelTabs
        tabs={tabs}
        active={activeTab}
        onActivate={(id) => {
          editPanel((panel) => ({ ...panel, active: id }));
          setDiff(null);
        }}
        onClose={closeTab}
        onAdd={(next) => {
          setDiff(null);
          openTool(next.id);
        }}
        onMove={moveTab}
      />
    </header>
  );

  return (
    <div className="flex h-dvh min-h-0">
      {sidebarOpen && (
        <WorkspaceSidebar
          ref={sidebar}
          taskId={taskId}
          workspacePath={workspacePath}
          canCreate={pending === null}
          addingWorkspace={pending === 'workspace'}
          addWorkspace={() => {
            void addWorkspace();
          }}
          selectTask={(id) => {
            setCreateError(null);
            setDiff(null);
            workbenchActions.select({ kind: 'session', id });
          }}
          createTask={(path) => {
            void createTask(path);
          }}
          deleteTask={async (id) => {
            await api.deleteTask(id);
            workbenchActions.removeTask(id);
            // Drop the session's panel too, which unmounts its shells and kills the ptys.
            setPanels(({ [id]: _removed, ...rest }) => rest);
          }}
          renameTask={async (id, title) => {
            workbenchActions.receiveTask(await api.renameTask(id, title));
          }}
          removeWorkspace={async (path) => {
            await api.removeWorkspace(path);
            setDiff(null);
            workbenchActions.removeWorkspace(path);
          }}
          onSearch={() => setPaletteOpen(true)}
          width={sidebarWidth}
          onResize={(value) => setSidebarWidth(Math.min(maxSidebar, Math.max(minSidebar, Math.round(value))))}
          onCollapse={() => setSidebarOpen(false)}
        />
      )}
      <div className="relative flex min-h-0 min-w-0 flex-1">
        <main ref={viewport} className="min-h-0 min-w-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain">
          <div ref={content} className="flex min-h-full flex-col">
            <WorkbenchHeader
              task={task}
              leading={
                sidebarOpen ? undefined : (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<PanelLeftOpen />}
                    aria-label="展开侧边栏"
                    title="展开侧边栏（⌘B）"
                    className="size-[36px]"
                    onClick={() => setSidebarOpen(true)}
                  />
                )
              }
            >
              {taskId && (
                <Button
                  ref={diffButton}
                  variant="ghost"
                  size="sm"
                  icon={<PanelRight />}
                  aria-label="右侧面板"
                  title="右侧面板（⌘L）"
                  aria-pressed={panelOpen}
                  aria-controls="workbench-panel"
                  className="aria-pressed:bg-accent-soft size-[32px]"
                  onClick={togglePanel}
                />
              )}
            </WorkbenchHeader>
            {createError && (
              <div className="shrink-0 px-4 pt-3 sm:px-7">
                <p
                  role="alert"
                  className="content-width border-line bg-danger-soft text-danger rounded-xl border p-3 text-sm wrap-anywhere"
                >
                  {createError}
                </p>
              </div>
            )}
            {taskId ? (
              <TaskConversation
                key={taskId}
                taskId={taskId}
                api={api}
                viewport={viewport}
                onContentChange={scrollToLatest}
                onOpenChanges={openTurnChanges}
              />
            ) : (
              <div className="grid flex-1 place-items-center px-4 py-6">
                <div className="w-full max-w-96 text-center">
                  <h2 className="truncate text-xl font-semibold tracking-tight" title={workspace?.path}>
                    {workspace?.name ?? '从本地工作区开始'}
                  </h2>
                  <Button
                    variant="outline"
                    icon={workspace ? <Plus /> : <FolderPlus />}
                    disabled={pending !== null}
                    onClick={() => {
                      void (workspace ? createTask(workspace.path) : addWorkspace());
                    }}
                    className="mt-4"
                  >
                    {pending === 'workspace' ? '正在选择…' : pending === 'session' ? '正在创建…' : workspace ? '新建会话' : '添加工作区'}
                  </Button>
                </div>
              </div>
            )}
            <Composer
              api={api}
              taskId={taskId}
              onSent={resumeFollowing}
              aboveVisible={showJump}
              above={
                <Button
                  variant="outline"
                  type="primary"
                  size="sm"
                  icon={<ArrowDown />}
                  aria-label="滚动到底部"
                  title="滚动到底部"
                  className="rounded-full shadow-lg"
                  onClick={jumpToBottom}
                />
              }
            />
          </div>
        </main>
        {taskId && (
          <QuestionNav key={taskId} api={api} taskId={taskId} viewport={viewport} onJumpStart={cancelFollowing} />
        )}
        {taskId && (
          <>
            {panelVisible && <DiffDivider size={diffSize} setSize={setDiffSize} />}
            {/* Kept in the tree while hidden so the shell and its scrollback outlive ⌘L. */}
            <aside
              id="workbench-panel"
              aria-label="右侧面板"
              style={{ flexBasis: `${diffSize}%` }}
              className={`${panelVisible ? 'flex' : 'hidden'} bg-canvas/85 min-h-0 min-w-0 shrink-0 flex-col overflow-hidden backdrop-blur-xl`}
            >
              {panelHeader}
              {/* Every session's shells stay mounted, so switching sessions does not restart them. */}
              {Object.entries(panels).flatMap(([session, entry]) =>
                entry.tabs
                  .filter((tab) => tab.tool === 'terminal')
                  .map((tab) => (
                    <TerminalPanel
                      key={`${session}:${tab.id}`}
                      api={api}
                      cwd={allTasks.find((item) => item.id === session)?.workspace ?? ''}
                      hidden={session !== taskId || tab.id !== activeTab}
                    />
                  ))
              )}
              {activeEntry?.tool === 'changes' ? (
                <ChangesPanel
                  key={taskId}
                  api={api}
                  taskId={taskId}
                  changes={openDiff?.historical ?? latest}
                  latest={!openDiff?.historical}
                  loading={!history && !openDiff?.historical}
                />
              ) : activeEntry ? null : (
                <PanelPicker onPick={pickTool} />
              )}
            </aside>
          </>
        )}
      </div>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        commands={paletteCommands}
        sessions={paletteSessions}
        onSelectSession={(id) => {
          setCreateError(null);
          setDiff(null);
          workbenchActions.select({ kind: 'session', id });
        }}
      />
      <TaskNotices />
    </div>
  );
}
