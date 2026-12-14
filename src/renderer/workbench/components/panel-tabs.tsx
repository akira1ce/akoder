import * as DropdownMenu from "@animate-ui/react/primitives/radix-ui/dropdown-menu"
import { Plus, X } from "lucide-react"
import { useState } from "react"
import { panelTools, type PanelTool } from "./panel-tools.tsx"

/** One open tab: a terminal instance, or the single changes view. */
export interface PanelTab {
  /** Unique per instance; `changes` for the changes view. */
  id: string
  tool: PanelTool["id"]
  /** Short name on the tab. */
  title: string
}

interface PanelTabsProps {
  tabs: readonly PanelTab[]
  active: string | null
  onActivate(id: string): void
  onClose(id: string): void
  onAdd(tool: PanelTool): void
  /** Puts the tab at `index`; both the drag and ⌥←/→ land here. */
  onMove(id: string, index: number): void
}

/** Tabs for the open panels, drag-reorderable, plus the menu that opens another one. */
export function PanelTabs({ tabs, active, onActivate, onClose, onAdd, onMove }: PanelTabsProps) {
  const [dragging, setDragging] = useState<string | null>(null)
  // With nothing open the picker below is the entry point; a lone "+" would just repeat it.
  if (!tabs.length) return null

  return (
    <div
      className="flex min-w-0 items-center gap-1 [-webkit-app-region:no-drag]"
      // Accepting the drop anywhere in the strip is what stops Chromium from animating the drag
      // image back to the tab's old place; the reorder itself already happened on dragover.
      onDragOver={(event) => {
        if (!dragging) return
        event.preventDefault()
        event.dataTransfer.dropEffect = "move"
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(null)
      }}
    >
      {tabs.map((tab, index) => (
        <span
          key={tab.id}
          draggable
          onDragStart={(event) => {
            setDragging(tab.id)
            event.dataTransfer.effectAllowed = "move"
          }}
          onDragOver={(event) => {
            if (!dragging || dragging === tab.id) return
            event.preventDefault()
            event.dataTransfer.dropEffect = "move"
            onMove(dragging, index)
          }}
          onDragEnd={() => setDragging(null)}
          // Middle click closes, like every other tabbed surface people are used to.
          onAuxClick={(event) => {
            if (event.button !== 1) return
            event.preventDefault()
            onClose(tab.id)
          }}
          className={`flex min-w-0 items-center gap-1.5 rounded-md py-1 pr-1 pl-2.5 select-none ${
            tab.id === active ? "bg-surface" : "hover:bg-surface/60"
          } ${tab.id === dragging ? "opacity-50" : ""}`}
        >
          <button
            type="button"
            onClick={() => onActivate(tab.id)}
            onKeyDown={(event) => {
              if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return
              event.preventDefault()
              onMove(tab.id, index + (event.key === "ArrowLeft" ? -1 : 1))
            }}
            aria-pressed={tab.id === active}
            className="min-w-0 truncate text-[13px] focus-visible:-outline-offset-2"
          >
            {tab.title}
          </button>
          <button
            type="button"
            aria-label={`关闭${tab.title}`}
            title={`关闭${tab.title}`}
            onClick={() => onClose(tab.id)}
            className="grid size-5 shrink-0 place-items-center rounded text-muted hover:bg-accent-soft hover:text-ink focus-visible:-outline-offset-1"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </span>
      ))}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger
          aria-label="打开面板"
          title="打开面板"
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
            <DropdownMenu.Label className="px-2 pt-1 pb-1.5 text-[11px] font-medium text-muted">打开面板</DropdownMenu.Label>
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
