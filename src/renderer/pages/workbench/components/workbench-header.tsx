import type { ReactNode } from 'react';
import type { TaskSummary } from '../../../../shared/workbench.ts';
import { taskStatus } from '../utils/constant.ts';

export function WorkbenchHeader({
  task,
  leading,
  children,
}: {
  task: TaskSummary | undefined;
  /** Rendered before the title, e.g. the button that brings the sidebar back. */
  leading?: ReactNode;
  children?: ReactNode;
}) {
  const status = task && taskStatus[task.status];

  return (
    <header
      className="border-line bg-canvas sticky top-0 z-10 flex shrink-0 items-center justify-between gap-3 border-b px-4 [-webkit-app-region:drag] sm:px-6"
      // Same height as the window controls and the sidebar's own header row; the sidebar's
      // absence moves the header under the window controls, so the leading button needs room.
      style={{
        height: 'var(--app-bar-height)',
        ...(leading && { paddingLeft: 'var(--traffic-light-inset)' }),
      }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        {leading && <div className="flex shrink-0 items-center [-webkit-app-region:no-drag]">{leading}</div>}
        <div className="flex min-w-0 items-center gap-2.5">
          {status && (
            <span role="status" className="text-muted inline-flex shrink-0 items-center gap-1.5 text-[11px]">
              <span className={`size-1.5 rounded-full ${status.dot}`} />
            </span>
          )}
          <h1 className="truncate text-[13px] font-semibold">{task?.title ?? '工作台'}</h1>
        </div>
      </div>
      {children && <div className="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">{children}</div>}
    </header>
  );
}
