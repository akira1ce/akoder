import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog"
import { CornerDownLeft, Search } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"

export interface PaletteCommand {
  id: string
  label: string
  /** Right-aligned shortcut or context. */
  hint?: string
  disabled?: boolean
  run(): void
}

export interface PaletteSession {
  id: string
  label: string
  workspace: string
}

interface CommandPaletteProps {
  open: boolean
  onOpenChange(open: boolean): void
  commands: readonly PaletteCommand[]
  sessions: readonly PaletteSession[]
  onSelectSession(id: string): void
}

type Row =
  | { kind: "heading"; key: string; label: string }
  | { kind: "command"; key: string; command: PaletteCommand }
  | { kind: "session"; key: string; session: PaletteSession }

/** ⌘K: one list for actions and sessions, filtered as you type. */
export function CommandPalette({ open, onOpenChange, commands, sessions, onSelectSession }: CommandPaletteProps) {
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const list = useRef<HTMLUListElement>(null)
  const needle = query.trim().toLowerCase()

  const rows = useMemo(() => {
    const match = (text: string) => !needle || text.toLowerCase().includes(needle)
    const next: Row[] = []
    const found = commands.filter((command) => match(command.label))
    if (found.length) {
      next.push({ kind: "heading", key: "heading-command", label: "动作" })
      for (const command of found) next.push({ kind: "command", key: `command-${command.id}`, command })
    }
    const hits = sessions.filter((session) => match(session.label) || match(session.workspace))
    if (hits.length) {
      next.push({ kind: "heading", key: "heading-session", label: needle ? "会话" : "最近的会话" })
      for (const session of hits.slice(0, 40)) next.push({ kind: "session", key: `session-${session.id}`, session })
    }
    return next
  }, [commands, needle, sessions])

  // Only actionable rows can be highlighted.
  const selectable = rows.map((row, index) => row.kind === "heading" ? -1 : index).filter((index) => index >= 0)
  const highlighted = selectable[Math.min(active, Math.max(selectable.length - 1, 0))]

  useEffect(() => {
    if (!open) return
    setQuery("")
    setActive(0)
  }, [open])

  useEffect(() => {
    const node = list.current?.querySelector('[aria-selected="true"]')
    node?.scrollIntoView?.({ block: "nearest" })
  }, [highlighted, open])

  function run(row: Row | undefined) {
    if (!row || row.kind === "heading") return
    if (row.kind === "command") {
      if (row.command.disabled) return
      onOpenChange(false)
      row.command.run()
      return
    }
    onSelectSession(row.session.id)
    onOpenChange(false)
  }

  function move(step: number) {
    if (!selectable.length) return
    const current = selectable.indexOf(highlighted)
    const next = Math.min(Math.max(current + step, 0), selectable.length - 1)
    setActive(next)
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />
        <Dialog.Content
          aria-label="命令面板"
          className="fixed inset-x-0 top-[12vh] z-50 mx-auto h-fit max-h-[70vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-line bg-canvas shadow-xl"
        >
          <Dialog.Title className="sr-only">命令面板</Dialog.Title>
          <div className="relative border-b border-line">
            <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              type="search"
              value={query}
              aria-label="搜索命令或会话"
              placeholder="搜索命令或会话"
              onChange={(event) => { setQuery(event.target.value); setActive(0) }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault()
                  move(1)
                } else if (event.key === "ArrowUp") {
                  event.preventDefault()
                  move(-1)
                } else if (event.key === "Enter") {
                  event.preventDefault()
                  run(rows[highlighted])
                }
              }}
              className="h-11 w-full bg-transparent pr-4 pl-10 text-sm outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
            />
          </div>
          {selectable.length ? (
            <ul ref={list} role="listbox" aria-label="命令和会话" className="max-h-[52vh] overflow-y-auto p-1.5">
              {rows.map((row, index) => {
                if (row.kind === "heading") {
                  return (
                    <li key={row.key} role="presentation" className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-muted">
                      {row.label}
                    </li>
                  )
                }
                const selected = index === highlighted
                const label = row.kind === "command" ? row.command.label : row.session.label
                const hint = row.kind === "command" ? row.command.hint : row.session.workspace
                const disabled = row.kind === "command" && row.command.disabled
                return (
                  <li
                    key={row.key}
                    role="option"
                    aria-selected={selected}
                    aria-disabled={disabled || undefined}
                    data-selected={selected}
                    title={label}
                    onMouseMove={() => setActive(selectable.indexOf(index))}
                    onClick={() => run(row)}
                    className={`flex min-h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] data-[selected=true]:bg-accent-soft ${disabled ? "opacity-45" : "cursor-pointer hover:bg-accent-soft"}`}
                  >
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {hint && <span className="shrink-0 truncate text-[11px] text-muted">{hint}</span>}
                    {selected && <CornerDownLeft size={12} aria-hidden="true" className="shrink-0 text-muted" />}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p role="status" className="px-4 py-8 text-center text-sm text-muted">没有匹配的命令或会话</p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
