import * as Collapsible from "@animate-ui/react/primitives/radix-ui/collapsible"
import { ChevronRight, FolderPlus, MessageSquare, Plus, Settings, Terminal, Trash2 } from "lucide-react"
import { useImperativeHandle, useRef, useState, type Ref } from "react"
import { Link } from "react-router"
import type { TaskSummary } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"
import { DeleteDialog, type DeleteDialogHandle } from "../../components/delete-dialog.tsx"
import { errorText } from "../../error-text.ts"
import { ThemeToggle } from "../../components/theme-toggle.tsx"
import { taskStatus } from "../constant.ts"
import { useWorkbench } from "../store.ts"

export interface WorkspaceSidebarHandle {
  reveal(path: string): void
}

interface SidebarProps {
  taskId: string | null
  workspacePath: string | undefined
  canCreate: boolean
  addingWorkspace: boolean
  addWorkspace(): void
  selectTask(id: string): void
  createTask(workspacePath: string): void
  deleteTask(id: string): Promise<void>
  renameTask(id: string, title: string): Promise<void>
  ref: Ref<WorkspaceSidebarHandle>
}

export function WorkspaceSidebar({
  taskId, workspacePath, canCreate, addingWorkspace, addWorkspace, selectTask, createTask, deleteTask, renameTask, ref,
}: SidebarProps) {
  const workspaces = useWorkbench((state) => state.workspaces)
  const tasks = useWorkbench((state) => state.tasks)
  const [collapsed, setCollapsed] = useState(() => new Set<string>())
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null)
  const [renameError, setRenameError] = useState<string | null>(null)
  const renaming = useRef(false)
  const rows = useRef(new Map<string, HTMLLIElement>())
  const deleteDialogRef = useRef<DeleteDialogHandle>(null)
  const sessions = new Map<string, TaskSummary[]>()
  for (const task of tasks) {
    const group = sessions.get(task.workspace)
    if (group) group.push(task)
    else sessions.set(task.workspace, [task])
  }

  function setOpen(path: string, open: boolean) {
    setCollapsed((current) => {
      const wasOpen = !current.has(path)
      if (wasOpen === open) return current
      const next = new Set(current)
      if (open) next.delete(path)
      else next.add(path)
      return next
    })
  }

  function beginRename(session: TaskSummary) {
    setRenameError(null)
    setEditing({ id: session.id, value: session.title })
  }

  async function commitRename() {
    const draft = editing
    if (!draft || renaming.current) return
    renaming.current = true
    setEditing(null)
    try {
      const title = draft.value.replace(/\s+/g, " ").trim()
      // An empty name is not an error, it just keeps the old one.
      if (title && title !== tasks.find((task) => task.id === draft.id)?.title) await renameTask(draft.id, title)
    } catch (cause) {
      setRenameError(errorText(cause, "无法重命名会话。"))
    } finally {
      renaming.current = false
    }
  }

  useImperativeHandle(ref, () => ({
    reveal(path) {
      setOpen(path, true)
      requestAnimationFrame(() => rows.current.get(path)?.scrollIntoView({ block: "nearest" }))
    },
  }))

  return (
    <aside className="flex min-h-0 min-w-0 flex-col bg-sidebar px-3 pt-[calc(var(--titlebar-height)+0.5rem)]">
      <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-stretch sm:gap-2">
        <div className="flex h-8 items-center gap-2 px-2">
          <Terminal size={17} className="shrink-0 text-muted" />
          <span className="text-sm font-semibold tracking-tight">Akoder</span>
        </div>
        <Button variant="ghost" size="sm" icon={<FolderPlus />} disabled={!canCreate} onClick={addWorkspace} className="font-medium sm:justify-start">
          {addingWorkspace ? "正在选择…" : "添加工作区"}
        </Button>
      </div>
      <nav aria-label="工作区和会话" className="mt-1 -mx-1 max-h-52 min-h-0 overflow-y-auto px-1 pb-2 sm:mt-5 sm:max-h-none sm:pb-4">
        {renameError && <p role="alert" className="px-2 py-1 text-xs text-danger wrap-anywhere">{renameError}</p>}
        <ul className="space-y-1 py-0.5">
          {workspaces.map((item) => {
            const group = sessions.get(item.path)
            const selected = item.path === workspacePath && taskId === null
            return (
              <Collapsible.Root key={item.path} open={!collapsed.has(item.path)} onOpenChange={(open) => setOpen(item.path, open)} asChild>
                <li ref={(element) => {
                  if (element) rows.current.set(item.path, element)
                  else rows.current.delete(item.path)
                }}>
                  <div className={`flex min-w-0 items-center gap-0.5 rounded-lg ${selected ? "bg-accent-soft" : "hover:bg-accent-soft/65"}`}>
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      icon={<ChevronRight className="size-3.5 text-muted group-data-[state=open]:rotate-90 motion-safe:transition-transform" />}
                      className="group min-w-0 flex-1 justify-start text-left text-[13px] not-disabled:hover:bg-transparent focus-visible:-outline-offset-2"
                    >
                      <Collapsible.Trigger title={item.path}>
                        <span className="truncate">{item.name}</span>
                      </Collapsible.Trigger>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Plus />}
                      disabled={!canCreate}
                      aria-label={`在 ${item.name} 新建会话`}
                      title="新建会话"
                      onClick={() => createTask(item.path)}
                      className="text-muted focus-visible:-outline-offset-2"
                    />
                  </div>
                  <Collapsible.Content className="overflow-hidden">
                    {group ? (
                      <ul className="mt-0.5 space-y-0.5 pl-4">
                        {group.map((session) => (
                          <li
                            key={session.id}
                            className={`group/session flex min-w-0 items-center gap-0.5 rounded-lg ${session.id === taskId ? "bg-accent-soft" : "hover:bg-accent-soft/65"}`}
                          >
                            {editing?.id === session.id ? (
                              <input
                                autoFocus
                                aria-label="会话名称"
                                className="mx-0.5 min-w-0 flex-1 rounded-md border border-focus bg-canvas px-2 py-1 text-[13px] outline-none"
                                value={editing.value}
                                onChange={(event) => setEditing({ id: session.id, value: event.target.value })}
                                onFocus={(event) => event.currentTarget.select()}
                                onBlur={() => { void commitRename() }}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault()
                                    void commitRename()
                                  } else if (event.key === "Escape") {
                                    event.preventDefault()
                                    setEditing(null)
                                  }
                                }}
                              />
                            ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<MessageSquare className="size-[13px] text-muted" />}
                              aria-current={session.id === taskId ? "page" : undefined}
                              title={`${session.title}（双击或 F2 重命名）`}
                              onClick={() => selectTask(session.id)}
                              onDoubleClick={() => beginRename(session)}
                              onKeyDown={(event) => {
                                if (event.key !== "F2") return
                                event.preventDefault()
                                beginRename(session)
                              }}
                              className="min-w-0 flex-1 justify-start text-left text-[13px] font-normal not-disabled:hover:bg-transparent focus-visible:-outline-offset-2"
                            >
                              <span className="truncate">{session.title}</span>
                              {session.status !== "idle" && (
                                <span className="ml-auto flex shrink-0 items-center">
                                  <span className={`size-1.5 rounded-full ${taskStatus[session.status].dot}`} />
                                  <span className="sr-only">{taskStatus[session.status].label}</span>
                                </span>
                              )}
                            </Button>
                            )}
                            <Button
                              variant="ghost"
                              type="error"
                              size="sm"
                              icon={<Trash2 className="size-3.5" />}
                              aria-label={`删除会话 ${session.title}`}
                              aria-haspopup="dialog"
                              disabled={session.status === "running" || session.status === "waiting"}
                              className="text-muted not-disabled:hover:text-danger focus-visible:-outline-offset-2 [@media(hover:hover)]:opacity-0 group-hover/session:opacity-100 group-focus-within/session:opacity-100"
                              onClick={() => deleteDialogRef.current?.handleOpen({
                                id: session.id,
                                description: `将永久删除“${session.title}”的会话历史和草稿。`,
                              })}
                            />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="py-1.5 pl-8 text-xs text-muted">暂无会话</p>
                    )}
                  </Collapsible.Content>
                </li>
              </Collapsible.Root>
            )
          })}
        </ul>
      </nav>
      <div className="mt-auto shrink-0 space-y-0.5 border-t border-line py-2">
        <Button asChild variant="ghost" size="sm" icon={<Settings className="text-muted" />} className="w-full justify-start font-medium">
          <Link to="/settings">设置</Link>
        </Button>
        <ThemeToggle />
      </div>
      <DeleteDialog label="删除会话" ref={deleteDialogRef} onDelete={deleteTask} />
    </aside>
  )
}
