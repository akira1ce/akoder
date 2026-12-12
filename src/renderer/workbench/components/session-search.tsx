import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog"
import { MessageSquare, Search } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import type { TaskSummary, Workspace } from "../../../shared/workbench.ts"
import { taskStatus } from "../constant.ts"

interface SessionSearchProps {
  open: boolean
  onOpenChange(open: boolean): void
  tasks: readonly TaskSummary[]
  workspaces: readonly Workspace[]
  onSelect(id: string): void
}

/** A flat list of every session, filtered as you type: the sidebar only shows the tree. */
export function SessionSearch({ open, onOpenChange, tasks, workspaces, onSelect }: SessionSearchProps) {
  const [query, setQuery] = useState("")
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLUListElement>(null)
  const names = useMemo(() => new Map(workspaces.map((workspace) => [workspace.path, workspace.name])), [workspaces])
  const needle = query.trim().toLowerCase()
  const results = useMemo(
    () => (needle ? tasks.filter((task) => task.title.toLowerCase().includes(needle) || (names.get(task.workspace) ?? "").toLowerCase().includes(needle)) : tasks)
      .slice(0, 60),
    [names, needle, tasks],
  )
  const active = Math.min(index, Math.max(results.length - 1, 0))

  useEffect(() => {
    if (!open) return
    setQuery("")
    setIndex(0)
  }, [open])

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" })
  }, [active, open])

  function choose(task: TaskSummary) {
    onSelect(task.id)
    onOpenChange(false)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Content
          aria-label="搜索会话"
          className="fixed inset-x-0 top-[12vh] z-50 mx-auto h-fit max-h-[70vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-line bg-canvas shadow-xl"
        >
          <Dialog.Title className="sr-only">搜索会话</Dialog.Title>
          <div className="relative border-b border-line">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              type="search"
              value={query}
              aria-label="搜索会话"
              placeholder="搜索会话标题或工作区"
              onChange={(event) => {
                setQuery(event.target.value)
                setIndex(0)
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault()
                  setIndex((current) => Math.min(current + 1, results.length - 1))
                } else if (event.key === "ArrowUp") {
                  event.preventDefault()
                  setIndex((current) => Math.max(current - 1, 0))
                } else if (event.key === "Enter" && results[active]) {
                  event.preventDefault()
                  choose(results[active])
                }
              }}
              className="h-11 w-full bg-transparent pr-4 pl-10 text-sm outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
          </div>
          {results.length ? (
            <ul ref={list} role="listbox" aria-label="会话" className="max-h-[52vh] overflow-y-auto p-1.5">
              {results.map((task, itemIndex) => {
                const status = taskStatus[task.status]
                return (
                  <li
                    key={task.id}
                    role="option"
                    aria-selected={itemIndex === active}
                    data-selected={itemIndex === active}
                    title={task.title}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-accent-soft data-[selected=true]:bg-accent-soft"
                    onMouseMove={() => setIndex(itemIndex)}
                    onClick={() => choose(task)}
                  >
                    <MessageSquare size={14} aria-hidden="true" className="shrink-0 text-muted" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px]">{task.title}</span>
                      <span className="block truncate text-xs text-muted">{names.get(task.workspace) ?? task.workspace}</span>
                    </span>
                    {task.status !== "idle" && (
                      <span className={`size-1.5 shrink-0 rounded-full ${status.dot}`} title={status.label} />
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p role="status" className="px-4 py-8 text-center text-sm text-muted">
              {tasks.length ? "没有匹配的会话" : "还没有会话"}
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
