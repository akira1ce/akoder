import * as Popover from '@animate-ui/react/primitives/radix-ui/popover';
import { LoaderCircle } from 'lucide-react';
import type { TaskContext } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';

interface ContextControlProps {
  context: TaskContext;
  busy: boolean;
  disabled: boolean;
  onCompact(): void;
}

const shortTokens = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** The share of the context window in use: a ring reads faster than a pie glyph beside a number. */
function Ring({ percent }: { percent: number | null }) {
  const radius = 9;
  const circumference = 2 * Math.PI * radius;
  const used = Math.max(0, Math.min(100, percent ?? 0));
  const tone = percent !== null && percent >= 90 ? 'stroke-danger' : percent !== null && percent >= 70 ? 'stroke-warning' : 'stroke-muted';
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 shrink-0">
      {/* Rotated around its own centre, so the arc starts at 12 o'clock instead of 3 o'clock. */}
      <g transform="rotate(-90 12 12)">
        <circle cx="12" cy="12" r={radius} fill="none" strokeWidth="3" className="stroke-line" />
        {percent !== null && (
          <circle
            cx="12"
            cy="12"
            r={radius}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - used / 100)}
            className={`${tone} motion-safe:transition-[stroke-dashoffset] motion-safe:duration-300`}
          />
        )}
      </g>
    </svg>
  );
}

export function ContextControl({ context, busy, disabled, onCompact }: ContextControlProps) {
  const { tokens, contextWindow, autoCompaction } = context;
  const percent = tokens === null ? null : Math.round((tokens / contextWindow) * 100);
  const used = tokens === null ? '—' : `≈${shortTokens.format(tokens).toUpperCase()}`;
  const capacity = shortTokens.format(contextWindow).toUpperCase();
  const label = busy ? '压缩中…' : `${used} / ${capacity}`;

  return (
    <Popover.Root>
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="text-muted gap-1.5 px-2 text-xs font-medium tabular-nums"
        icon={busy ? <LoaderCircle className="size-3.5 motion-safe:animate-spin" /> : <Ring percent={percent} />}
      >
        <Popover.Trigger aria-label={`上下文占用 ${label}`}>{label}</Popover.Trigger>
      </Button>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="start"
          sideOffset={8}
          aria-label="上下文详情"
          className="border-line bg-canvas z-50 w-72 max-w-(--radix-popover-content-available-width) space-y-2.5 rounded-xl border p-3 text-sm shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">上下文占用</h2>
            {percent !== null && <span className="text-muted text-xs tabular-nums">{percent}%</span>}
          </div>
          <p className="text-muted text-xs tabular-nums">
            {tokens === null
              ? `待统计，窗口 ${contextWindow.toLocaleString()} tokens`
              : `约 ${tokens.toLocaleString()} / ${contextWindow.toLocaleString()} tokens`}
          </p>
          {tokens !== null && (
            <progress
              aria-label="上下文占用"
              max={contextWindow}
              value={Math.min(tokens, contextWindow)}
              className="accent-accent block h-1.5 w-full"
            />
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted text-xs">自动压缩已{autoCompaction ? '开启' : '关闭'}</span>
            <Button size="sm" variant="outline" disabled={disabled} onClick={onCompact}>
              {busy ? '压缩中…' : '压缩上下文'}
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
