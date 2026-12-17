import { FileDiff, SquareTerminal, type LucideIcon } from "lucide-react"

/** Everything the right-hand panel can host. A new tool adds an entry here and a branch in the page. */
export interface PanelTool {
  id: "changes" | "terminal"
  /** Menu entry and picker card. */
  label: string
  /** Short name on the tab. */
  title: string
  description: string
  shortcut: string
  icon: LucideIcon
}

export const panelTools: readonly PanelTool[] = [
  {
    id: "changes",
    label: "打开变更",
    title: "变更",
    description: "本轮改动的文件、逐行 diff，以及提交",
    shortcut: "⌘⇧D",
    icon: FileDiff,
  },
  {
    id: "terminal",
    label: "新建终端",
    title: "终端",
    description: "在当前工作区新开一个 shell",
    shortcut: "⌘⇧T",
    icon: SquareTerminal,
  },
]

/** Shown when the panel is open with nothing selected, like an empty canvas. */
export function PanelPicker({ onPick }: { onPick(tool: PanelTool): void }) {
  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto p-3">
      {/* `m-auto` centres the list and lets it scroll from the top once it outgrows the panel. */}
      <ul className="m-auto w-full max-w-sm space-y-2">
        {panelTools.map((tool) => {
          const Icon = tool.icon
          return (
            <li key={tool.id}>
              <button
                type="button"
                onClick={() => onPick(tool)}
                className="flex w-full items-center gap-3 rounded-xl border border-line bg-canvas/60 p-3 text-left hover:bg-surface focus-visible:-outline-offset-2"
              >
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-lg bg-surface text-muted">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{tool.label}</span>
                  <span className="block truncate text-xs text-muted">{tool.description}</span>
                </span>
                <kbd className="shrink-0 font-sans text-[11px] text-muted">{tool.shortcut}</kbd>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
