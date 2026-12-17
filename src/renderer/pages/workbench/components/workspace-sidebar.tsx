import * as Collapsible from '@animate-ui/react/primitives/radix-ui/collapsible';
import * as DropdownMenu from '@animate-ui/react/primitives/radix-ui/dropdown-menu';
import { Copy, Folder, FolderOpen, FolderPlus, MoreHorizontal, PanelLeftClose, Pencil, Plus, Search, Settings, Trash2 } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link } from 'react-router';
import type { TaskSummary } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { DeleteDialog, type DeleteDialogHandle } from '../../../components/delete-dialog.tsx';
import { ThemeToggle } from '../../../components/theme-toggle.tsx';
import { errorText } from '../../../error-text.ts';
import { taskStatus } from '../utils/constant.ts';
import { useWorkbench } from '../store.ts';

export interface WorkspaceSidebarHandle {
  reveal(path: string): void;
}

interface SidebarProps {
  taskId: string | null;
  workspacePath: string | undefined;
  canCreate: boolean;
  addingWorkspace: boolean;
  addWorkspace(): void;
  selectTask(id: string): void;
  createTask(workspacePath: string): void;
  deleteTask(id: string): Promise<void>;
  renameTask(id: string, title: string): Promise<void>;
  removeWorkspace(path: string): Promise<void>;
  onSearch(): void;
  width: number;
  onResize(width: number): void;
  onCollapse(): void;
  ref: Ref<WorkspaceSidebarHandle>;
}

const collapsedKey = 'akoder:sidebar-collapsed';

function storedCollapsed() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(collapsedKey) ?? '[]');
    return new Set(Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set<string>();
  }
}

function SidebarAction({
  icon,
  label,
  hint,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  disabled?: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="text-ink not-disabled:hover:bg-accent-soft flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] disabled:opacity-55"
    >
      <span aria-hidden="true" className="text-muted inline-flex size-4 shrink-0 items-center justify-center [&_svg]:size-4">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <kbd className="text-muted shrink-0 font-sans text-[11px]">{hint}</kbd>}
    </button>
  );
}

/** Hover actions stay out of the way until their own row is hovered or focused. */
const onWorkspaceHover = '[@media(hover:hover)]:opacity-0 group-hover/workspace:opacity-100 group-focus-within/workspace:opacity-100';
const onSessionHover = '[@media(hover:hover)]:opacity-0 group-hover/session:opacity-100 group-focus-within/session:opacity-100';

function RowMenu({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={label}
        title={label}
        className={`text-muted hover:bg-accent-soft data-[state=open]:bg-accent-soft inline-flex size-8 shrink-0 items-center justify-center rounded-lg focus-visible:-outline-offset-2 data-[state=open]:opacity-100 ${className}`}
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="border-line bg-canvas z-50 min-w-44 rounded-lg border p-1 shadow-lg outline-none"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function RowMenuItem({
  icon,
  danger,
  onSelect,
  children,
}: {
  icon: ReactNode;
  danger?: boolean;
  onSelect(): void;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu.Item
      onSelect={onSelect}
      className={`data-highlighted:bg-surface flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 text-[13px] outline-none ${danger ? 'text-danger data-highlighted:bg-danger-soft' : 'text-ink'}`}
    >
      <span aria-hidden="true" className="inline-flex size-4 items-center justify-center [&_svg]:size-3.5">
        {icon}
      </span>
      {children}
    </DropdownMenu.Item>
  );
}

export function WorkspaceSidebar({
  taskId,
  workspacePath,
  canCreate,
  addingWorkspace,
  addWorkspace,
  selectTask,
  createTask,
  deleteTask,
  renameTask,
  removeWorkspace,
  onSearch,
  width,
  onResize,
  onCollapse,
  ref,
}: SidebarProps) {
  const user = useWorkbench((state) => state.user);
  const workspaces = useWorkbench((state) => state.workspaces);
  const tasks = useWorkbench((state) => state.tasks);
  const drag = useRef<{ start: number; width: number } | null>(null);
  const [collapsed, setCollapsed] = useState(storedCollapsed);
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const renaming = useRef(false);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const deleteDialogRef = useRef<DeleteDialogHandle>(null);
  const removeWorkspaceRef = useRef<DeleteDialogHandle>(null);
  const sessions = new Map<string, TaskSummary[]>();
  for (const task of tasks) {
    const group = sessions.get(task.workspace);
    if (group) group.push(task);
    else sessions.set(task.workspace, [task]);
  }

  useEffect(() => {
    try {
      localStorage.setItem(collapsedKey, JSON.stringify([...collapsed]));
    } catch {
      // A blocked storage only loses the remembered state.
    }
  }, [collapsed]);

  function setOpen(path: string, open: boolean) {
    setCollapsed((current) => {
      const wasOpen = !current.has(path);
      if (wasOpen === open) return current;
      const next = new Set(current);
      if (open) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function beginRename(session: TaskSummary) {
    setRenameError(null);
    setEditing({ id: session.id, value: session.title });
  }

  async function commitRename() {
    const draft = editing;
    if (!draft || renaming.current) return;
    renaming.current = true;
    setEditing(null);
    try {
      const title = draft.value.replace(/\s+/g, ' ').trim();
      // An empty name is not an error, it just keeps the old one.
      if (title && title !== tasks.find((task) => task.id === draft.id)?.title) await renameTask(draft.id, title);
    } catch (cause) {
      setRenameError(errorText(cause, '无法重命名会话。'));
    } finally {
      renaming.current = false;
    }
  }

  useImperativeHandle(ref, () => ({
    reveal(path) {
      setOpen(path, true);
      requestAnimationFrame(() => rows.current.get(path)?.scrollIntoView({ block: 'nearest' }));
    },
  }));

  return (
    <aside style={{ width }} className="bg-sidebar relative flex min-h-0 min-w-0 shrink-0 flex-col overflow-hidden px-3">
      <div
        className="flex shrink-0 items-center justify-end gap-0.5 [-webkit-app-region:drag]"
        // Same height as the window controls, so the buttons line up with them.
        style={{ height: 'var(--app-bar-height)' }}
      >
        <button
          type="button"
          aria-label="收起侧边栏"
          title="收起侧边栏（⌘B）"
          onClick={onCollapse}
          className="text-muted hover:bg-accent-soft grid size-[36px] shrink-0 place-items-center rounded-lg [-webkit-app-region:no-drag] focus-visible:-outline-offset-2"
        >
          <PanelLeftClose className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-1.5 flex shrink-0 flex-col">
        <SidebarAction icon={<Search />} label="搜索会话" hint="⌘K" onClick={onSearch} />
        <SidebarAction
          icon={<Plus />}
          label="新建会话"
          hint="⌘N"
          disabled={!canCreate || !workspacePath}
          onClick={() => {
            if (workspacePath) createTask(workspacePath);
          }}
        />
      </div>
      <Button
        variant="outline"
        size="sm"
        icon={<FolderPlus className="size-4" />}
        disabled={!canCreate}
        onClick={addWorkspace}
        className="text-muted not-disabled:hover:text-ink mt-2.5 w-full shrink-0 justify-center border-dashed font-medium"
      >
        {addingWorkspace ? '正在选择…' : '添加工作区'}
      </Button>
      <nav aria-label="工作区和会话" className="-mx-1 mt-1 max-h-52 min-h-0 overflow-y-auto px-1 pb-2 sm:mt-4 sm:max-h-none sm:pb-4">
        {renameError && (
          <p role="alert" className="text-danger px-2 py-1 text-xs wrap-anywhere">
            {renameError}
          </p>
        )}
        <ul className="space-y-0.5 py-0.5">
          {workspaces.map((item) => {
            const group = sessions.get(item.path);
            const selected = item.path === workspacePath && taskId === null;
            return (
              <Collapsible.Root key={item.path} open={!collapsed.has(item.path)} onOpenChange={(open) => setOpen(item.path, open)} asChild>
                <li
                  ref={(element) => {
                    if (element) rows.current.set(item.path, element);
                    else rows.current.delete(item.path);
                  }}
                >
                  <div
                    className={`group/workspace flex min-w-0 items-center gap-0.5 rounded-lg pr-0.5 ${selected ? 'bg-accent-soft' : 'hover:bg-accent-soft/60'}`}
                  >
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      icon={
                        collapsed.has(item.path) ? <Folder className="text-muted size-4" /> : <FolderOpen className="text-muted size-4" />
                      }
                      className="min-w-0 flex-1 justify-start text-left text-[13px] font-medium not-disabled:hover:bg-transparent focus-visible:-outline-offset-2"
                    >
                      <Collapsible.Trigger title={item.path}>
                        <span className="truncate">{item.name}</span>
                      </Collapsible.Trigger>
                    </Button>
                    <RowMenu label={`${item.name} 的操作`} className={onWorkspaceHover}>
                      <RowMenuItem icon={<Plus />} onSelect={() => createTask(item.path)}>
                        新建会话
                      </RowMenuItem>
                      <RowMenuItem
                        icon={<Copy />}
                        onSelect={() => {
                          void navigator.clipboard.writeText(item.path).catch(() => {});
                        }}
                      >
                        复制工作区路径
                      </RowMenuItem>
                      <RowMenuItem
                        icon={<Trash2 />}
                        danger
                        onSelect={() =>
                          removeWorkspaceRef.current?.handleOpen({
                            id: item.path,
                            description: `将移除工作区“${item.name}”并删除其下 ${group?.length ?? 0} 个会话。磁盘上的项目文件不受影响。`,
                          })
                        }
                      >
                        移除工作区
                      </RowMenuItem>
                    </RowMenu>
                  </div>
                  <Collapsible.Content className="overflow-hidden">
                    {group ? (
                      <ul className="mt-0.5 space-y-0.5">
                        {group.map((session) => (
                          <li
                            key={session.id}
                            className={`group/session flex min-w-0 items-center gap-0.5 rounded-lg pr-0.5 ${session.id === taskId ? 'bg-accent-soft' : 'hover:bg-accent-soft/60'}`}
                          >
                            {editing?.id === session.id ? (
                              <input
                                autoFocus
                                aria-label="会话名称"
                                className="border-focus bg-canvas mx-0.5 ml-6 min-w-0 flex-1 rounded-md border px-2 py-1 text-[13px] outline-none"
                                value={editing.value}
                                onChange={(event) => setEditing({ id: session.id, value: event.target.value })}
                                onFocus={(event) => event.currentTarget.select()}
                                onBlur={() => {
                                  void commitRename();
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault();
                                    void commitRename();
                                  } else if (event.key === 'Escape') {
                                    event.preventDefault();
                                    setEditing(null);
                                  }
                                }}
                              />
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-current={session.id === taskId ? 'page' : undefined}
                                title={`${session.title}（双击或 F2 重命名）`}
                                onClick={() => selectTask(session.id)}
                                onDoubleClick={() => beginRename(session)}
                                onKeyDown={(event) => {
                                  if (event.key !== 'F2') return;
                                  event.preventDefault();
                                  beginRename(session);
                                }}
                                className="min-w-0 flex-1 justify-start pl-2 text-left text-[13px] font-normal not-disabled:hover:bg-transparent focus-visible:-outline-offset-2"
                              >
                                {/* A fixed slot keeps every title on the same line whether or not a status shows. */}
                                <span className="flex w-3 shrink-0 justify-center">
                                  {session.status !== 'idle' && (
                                    <span
                                      className={`size-1.5 rounded-full ${taskStatus[session.status].dot} ${session.status === 'running' ? 'motion-safe:animate-pulse' : ''}`}
                                      title={taskStatus[session.status].label}
                                    />
                                  )}
                                </span>
                                <span className={`min-w-0 truncate ${session.id === taskId ? 'text-ink' : ''}`}>{session.title}</span>
                              </Button>
                            )}
                            <RowMenu label={`${session.title} 的操作`} className={onSessionHover}>
                              <RowMenuItem icon={<Pencil />} onSelect={() => beginRename(session)}>
                                重命名
                              </RowMenuItem>
                              <RowMenuItem
                                icon={<Trash2 />}
                                danger
                                onSelect={() =>
                                  deleteDialogRef.current?.handleOpen({
                                    id: session.id,
                                    description: `将永久删除“${session.title}”的会话历史和草稿。`,
                                  })
                                }
                              >
                                删除会话
                              </RowMenuItem>
                            </RowMenu>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted mt-0.5 py-1 pl-6 text-xs">还没有会话</p>
                    )}
                  </Collapsible.Content>
                </li>
              </Collapsible.Root>
            );
          })}
        </ul>
      </nav>
      <div className="border-line mt-auto flex shrink-0 items-center gap-2 border-t py-2 pl-1">
        <span
          aria-hidden="true"
          className="bg-accent-soft grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold uppercase"
        >
          {(user || '?').slice(0, 1)}
        </span>
        <span title={user} className="min-w-0 flex-1 truncate text-[13px] font-medium">
          {user || '本地用户'}
        </span>
        <ThemeToggle compact />
        <Button
          asChild
          variant="ghost"
          size="sm"
          icon={<Settings className="text-muted" />}
          aria-label="设置"
          title="设置"
          className="shrink-0"
        >
          <Link to="/settings" />
        </Button>
      </div>

      {/* Drag the right edge to resize, like the changes panel's divider. */}
      <div
        role="separator"
        aria-label="调整侧边栏宽度"
        aria-orientation="vertical"
        aria-valuenow={width}
        tabIndex={0}
        className="bg-line hover:bg-muted/40 focus-visible:bg-muted absolute inset-y-0 right-0 z-10 hidden w-px cursor-col-resize touch-none select-none before:absolute before:-inset-x-1 before:inset-y-0 sm:block"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          drag.current = { start: event.clientX, width };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          onResize(start.width + (event.clientX - start.start));
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') onResize(width - 12);
          else if (event.key === 'ArrowRight') onResize(width + 12);
          else return;
          event.preventDefault();
        }}
      />
      <DeleteDialog label="删除会话" ref={deleteDialogRef} onDelete={deleteTask} />
      <DeleteDialog label="移除工作区" ref={removeWorkspaceRef} onDelete={removeWorkspace} />
    </aside>
  );
}
