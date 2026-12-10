import * as Popover from "@animate-ui/react/primitives/radix-ui/popover"
import { ChartPie, LoaderCircle } from "lucide-react"
import type { TaskContext } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"

interface ContextControlProps {
  context: TaskContext
  busy: boolean
  disabled: boolean
  onCompact(): void
}

const shortTokens = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })

export function ContextControl({ context, busy, disabled, onCompact }: ContextControlProps) {
  const { tokens, contextWindow, autoCompaction } = context
  const percent = tokens === null ? null : Math.round(tokens / contextWindow * 100)
  const used = tokens === null ? "—" : `≈${shortTokens.format(tokens).toLowerCase()}`
  const capacity = shortTokens.format(contextWindow).toLowerCase()
  const label = busy ? "压缩中…" : `${used} / ${capacity}`

  return (
    <Popover.Root>
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="gap-1.5 px-2 text-xs font-medium text-muted tabular-nums"
        icon={busy ? <LoaderCircle className="size-3.5 motion-safe:animate-spin" /> : <ChartPie className="size-3.5" />}
      >
        <Popover.Trigger aria-label={`上下文占用 ${label}`}>{label}</Popover.Trigger>
      </Button>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={8}
          aria-label="上下文详情"
          className="z-50 w-72 max-w-(--radix-popover-content-available-width) space-y-2.5 rounded-xl border border-line bg-canvas p-3 text-sm shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">上下文占用</h2>
            {percent !== null && <span className="text-xs text-muted tabular-nums">{percent}%</span>}
          </div>
          <p className="text-xs text-muted tabular-nums">
            {tokens === null ? `待统计，窗口 ${contextWindow.toLocaleString()} tokens` : `约 ${tokens.toLocaleString()} / ${contextWindow.toLocaleString()} tokens`}
          </p>
          {tokens !== null && (
            <progress aria-label="上下文占用" max={contextWindow} value={Math.min(tokens, contextWindow)} className="block h-1.5 w-full accent-accent" />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">自动压缩已{autoCompaction ? "开启" : "关闭"}</span>
            <Button size="sm" variant="outline" disabled={disabled} onClick={onCompact}>
              {busy ? "压缩中…" : "压缩上下文"}
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
