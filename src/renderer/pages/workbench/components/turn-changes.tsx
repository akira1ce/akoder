import { FileDiff, List, ListTree } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ChangedFile, TurnChanges, WorkbenchApi } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { DiffDialog, FileDiffList, FileDiffTree, LineCounts } from './file-diff.tsx';

function TurnLineCounts({ files }: { files: readonly ChangedFile[] }) {
  return (
    <LineCounts
      additions={files.reduce((sum, file) => sum + file.additions, 0)}
      deletions={files.reduce((sum, file) => sum + file.deletions, 0)}
    />
  );
}

export function TurnChangesRow({ changes, onOpen }: { changes: TurnChanges; onOpen(): void }) {
  const count = new Set(changes.files.map((file) => file.path)).size;
  return (
    <li className="border-line flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-sm">
      <FileDiff size={16} className="text-muted shrink-0" aria-hidden="true" />
      <span className="font-medium">本轮变更 · {count} 个文件</span>
      <TurnLineCounts files={changes.files} />
      <Button variant="ghost" size="sm" className="ml-auto text-xs" onClick={onOpen}>
        查看变更
      </Button>
    </li>
  );
}

export function DiffDivider({ size, setSize }: { size: number; setSize(size: number): void }) {
  const drag = useRef<{ start: number; extent: number; size: number }>(null);
  const min = 28;
  const max = 72;
  const resize = (value: number) => setSize(Math.min(max, Math.max(min, Math.round(value))));
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="调整面板大小"
      aria-controls="workbench-panel"
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={size}
      className="bg-line hover:bg-muted/40 focus-visible:bg-muted relative z-10 w-px shrink-0 cursor-col-resize touch-none select-none before:absolute before:-inset-x-1 before:inset-y-0"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.currentTarget.parentElement) return;
        const rect = event.currentTarget.parentElement.getBoundingClientRect();
        drag.current = { start: event.clientX, extent: rect.width, size };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        resize(start.size + ((start.start - event.clientX) * 100) / start.extent);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') resize(size + 3);
        else if (event.key === 'ArrowRight') resize(size - 3);
        else if (event.key === 'Home') resize(min);
        else if (event.key === 'End') resize(max);
        else return;
        event.preventDefault();
      }}
    />
  );
}

interface PanelContentProps {
  api: WorkbenchApi;
  taskId: string;
  changes: TurnChanges | undefined;
  latest: boolean;
  loading: boolean;
}

const viewKey = 'akoder:changes-view';

/** The list is the default; a tree is what people switch to on a wide batch, and the choice sticks. */
function rememberedView(): 'list' | 'tree' {
  try {
    return localStorage.getItem(viewKey) === 'tree' ? 'tree' : 'list';
  } catch {
    return 'list';
  }
}

function PanelContent({ api, taskId, changes, latest, loading }: PanelContentProps) {
  const [opened, setOpened] = useState<number | null>(null);
  const [view, setView] = useState<'list' | 'tree'>(rememberedView);
  const files = changes?.files ?? [];

  function switchView(next: 'list' | 'tree') {
    setView(next);
    try {
      localStorage.setItem(viewKey, next);
    } catch {
      // A blocked storage only forgets the choice.
    }
  }

  function open(file: ChangedFile) {
    setOpened(files.findIndex((item) => item.id === file.id));
  }

  return (
    <>
      <h2 id="workbench-diff-title" className="sr-only">
        {latest ? '最后一轮变更' : '历史变更'}
      </h2>
      {/* The view's own tools sit below the tab bar, so more tabs never squeeze them out. */}
      {files.length > 0 && (
        <div className="border-line flex shrink-0 items-center gap-x-3 border-b px-3 py-1.5">
          <TurnLineCounts files={files} />
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <Button
              variant="ghost"
              size="sm"
              icon={view === 'list' ? <ListTree /> : <List />}
              title={view === 'list' ? '按目录树显示' : '按列表显示'}
              aria-label={view === 'list' ? '按目录树显示' : '按列表显示'}
              onClick={() => switchView(view === 'list' ? 'tree' : 'list')}
            />
          </div>
        </div>
      )}
      {!changes ? (
        <p role="status" className="text-muted px-4 py-6 text-sm">
          {loading ? '正在读取变更…' : '本轮无文件变更'}
        </p>
      ) : view === 'tree' ? (
        <FileDiffTree files={files} onOpen={open} />
      ) : (
        <FileDiffList files={files} onOpen={open} />
      )}
      <DiffDialog
        api={api}
        taskId={taskId}
        changesId={changes?.id ?? ''}
        files={files}
        index={opened}
        onIndex={setOpened}
        onClose={() => setOpened(null)}
      />
    </>
  );
}

/** Content of the changes tool; the page owns the panel container around it. */
export function ChangesPanel(props: PanelContentProps) {
  return <PanelContent key={`${props.latest}:${props.changes?.id ?? ''}`} {...props} />;
}
