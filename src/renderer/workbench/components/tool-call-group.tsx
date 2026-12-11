import * as Collapsible from "@animate-ui/react/primitives/radix-ui/collapsible"
import { ChevronRight } from "lucide-react"
import type { ReactNode } from "react"
import { CopyButton } from "../../components/copy-button.tsx"
import { toolName, toolStatus } from "../constant.ts"
import type { ToolActivity, ToolGroup } from "../types.ts"

function ToolDisclosure({ item, active, className = "min-w-0", label, children }: {
  item: ToolActivity
  active: boolean
  className?: string
  label?: string
  children?: ReactNode
}) {
  const status = label ? null : toolStatus[!active && item.status === "running" ? "error" : item.status]
  return (
    <Collapsible.Root asChild>
      <li className={className}>
        <Collapsible.Trigger className="group flex min-h-9 w-full items-center gap-2 px-3 text-left text-[13px] hover:bg-surface focus-visible:-outline-offset-2">
          <ChevronRight className="size-3.5 shrink-0 text-muted group-data-[state=open]:rotate-90 motion-safe:transition-transform" />
          <span className="shrink-0 font-medium">{label ?? toolName.get(item.name) ?? item.name}</span>
          {!label && item.path && <code title={item.path} className="min-w-0 truncate text-xs text-muted">{item.path}</code>}
          {status && <span className={`ml-auto shrink-0 text-xs ${status.color}`}>{status.label}</span>}
        </Collapsible.Trigger>
        <Collapsible.Content className="overflow-hidden">
          {children ?? (
            <div className="group/output relative border-t border-line bg-surface">
              {item.text && (
                <CopyButton
                  text={item.text}
                  label="复制工具输出"
                  className="absolute top-1.5 right-1.5 z-10 bg-surface text-muted [@media(hover:hover)]:opacity-0 group-hover/output:opacity-100 group-focus-within/output:opacity-100"
                />
              )}
              <pre tabIndex={0} className="max-h-44 overflow-auto py-2.5 pr-10 pl-8.5 text-xs leading-6 whitespace-pre-wrap wrap-anywhere focus-visible:-outline-offset-2">
                {item.text || (active && item.status === "running" ? "正在执行工具…" : "无工具输出")}
              </pre>
            </div>
          )}
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  )
}

export function ToolCallGroup({ group }: { group: ToolGroup }) {
  const { tools, active } = group
  const multiple = tools.length > 1

  return (
    <ToolDisclosure
      item={tools[0]}
      active={active}
      label={multiple ? `执行工具 ${tools.length} 次` : undefined}
      className="min-w-0 overflow-hidden rounded-lg "
    >
      {multiple ? (
        <ol aria-label="全部工具调用" className="max-h-80 overflow-y-auto overscroll-y-contain ">
          {tools.map((item) => <ToolDisclosure key={item.id} item={item} active={active} />)}
        </ol>
      ) : null}
    </ToolDisclosure>
  )
}
