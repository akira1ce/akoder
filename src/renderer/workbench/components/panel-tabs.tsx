import * as DropdownMenu from "@animate-ui/react/primitives/radix-ui/dropdown-menu"
import { Plus, X } from "lucide-react"
import { panelTools, type PanelTool } from "./panel-tools.tsx"

interface PanelTabsProps {
  open: readonly PanelTool["id"][]
  active: PanelTool["id"] | null
  onActivate(id: PanelTool["id"]): void
  onClose(id: PanelTool["id"]): void
  onAdd(tool: PanelTool): void
}

/** Tabs for the open tools, plus the menu that adds another one. */
export function PanelTabs({ open, active, onActivate, onClose, onAdd }: PanelTabsProps) {
  const opened = panelTools.filter((tool) => open.includes(tool.id))
  // With nothing open the picker below is the entry point; a lone "+" would just repeat it.
  if (!opened.length) return null

  return (
    <div className="flex min-w-0 items-center gap-1 [-webkit-app-region:no-drag]">
      {opened.map((tool) => (
        <span
          key={tool.id}
          className={`flex min-w-0 items-center gap-1.5 rounded-md py-1 pr-1 pl-2.5 ${tool.id === active ? "bg-surface" : "hover:bg-surface/60"}`}
        >
          <button
            type="button"
            onClick={() => onActivate(tool.id)}
            aria-pressed={tool.id === active}
            className="min-w-0 truncate text-[13px] focus-visible:-outline-offset-2"
          >
            {tool.title}
          </button>
          <button
            type="button"
            aria-label={`关闭${tool.title}`}
            title={`关闭${tool.title}`}
            onClick={() => onClose(tool.id)}
            className="grid size-5 shrink-0 place-items-center rounded text-muted hover:bg-accent-soft hover:text-ink focus-visible:-outline-offset-1"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </span>
      ))}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          aria-label="打开工具"
          title="打开工具"
          className="grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-surface data-[state=open]:bg-surface focus-visible:-outline-offset-2"
        >
          <Plus size={14} aria-hidden="true" />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={6}
            className="z-50 min-w-44 rounded-xl bg-canvas/80 p-1 shadow-xl backdrop-blur-xl outline-none"
          >
            <DropdownMenu.Label className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted">打开工具</DropdownMenu.Label>
            {panelTools.map((tool) => {
              const Icon = tool.icon
              return (
                <DropdownMenu.Item
                  key={tool.id}
                  onSelect={() => onAdd(tool)}
                  className="flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 text-[13px] outline-none data-highlighted:bg-surface"
                >
                  <Icon size={14} aria-hidden="true" className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate">{tool.label}</span>
                  <kbd className="shrink-0 font-sans text-[11px] text-muted">{tool.shortcut}</kbd>
                </DropdownMenu.Item>
              )
            })}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  )
}
