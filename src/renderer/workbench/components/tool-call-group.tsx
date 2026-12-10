import * as Collapsible from "@animate-ui/react/primitives/radix-ui/collapsible"
import { ChevronRight } from "lucide-react"
import type { ReactNode } from "react"
import { toolName, toolStatus } from "../constant.ts"
import type { ToolActivity, ToolGroup } from "../types.ts"

function ToolDisclosure({ item, active, className = "min-w-0", count = 1, children }: {
  item: ToolActivity
  active: boolean
  className?: string
  count?: number
  children?: ReactNode
}) {
  const status = toolStatus[!active && item.status === "running" ? "error" : item.status]
  return (
    <Collapsible.Root asChild>
      <li className={className}>
        <Collapsible.Trigger className="group flex min-h-9 w-full items-center gap-2 px-3 text-left text-[13px] hover:bg-surface focus-visible:-outline-offset-2">
          <ChevronRight size={14} className="shrink-0 text-muted group-data-[state=open]:rotate-90 motion-safe:transition-transform" />
          <span className="shrink-0 font-medium">{toolName.get(item.name) ?? item.name}</span>
          {item.path && <code title={item.path} className="min-w-0 truncate text-xs text-muted">{item.path}</code>}
          <span className="ml-auto flex shrink-0 items-center gap-2 text-xs">
            {count > 1 && <span className="text-muted">{count} 次</span>}
            <span className={status.color}>{status.label}</span>
          </span>
        </Collapsible.Trigger>
        <Collapsible.Content className="overflow-hidden">
          {children ?? (
            <pre tabIndex={0} className="max-h-60 overflow-auto border-t border-line bg-surface px-3 py-2.5 text-xs leading-6 whitespace-pre-wrap wrap-anywhere focus-visible:-outline-offset-2">
              {item.text || (active && item.status === "running" ? "正在执行工具…" : "无工具输出")}
            </pre>
          )}
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  )
}

export function ToolCallGroup({ group }: { group: ToolGroup }) {
  const { tools, active } = group
  const last = tools[tools.length - 1]
  const current = active ? tools.findLast((item) => item.status === "running") ?? last : last

  return (
    <ToolDisclosure item={current} active={active} count={tools.length} className="min-w-0 overflow-hidden rounded-lg border border-line">
      {tools.length > 1 ? (
        <ol aria-label="全部工具调用" className="divide-y divide-line border-t border-line bg-sidebar pl-3">
          {tools.map((item) => <ToolDisclosure key={item.id} item={item} active={active} />)}
        </ol>
      ) : null}
    </ToolDisclosure>
  )
}
