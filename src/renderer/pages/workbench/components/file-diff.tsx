import * as Dialog from '@animate-ui/react/primitives/radix-ui/dialog';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangedFile, WorkbenchApi } from '@/shared/workbench.ts';
import { Button } from '@render/components/button.tsx';
import { copyText } from '@render/components/copy-button.tsx';
import { errorText } from '@render/error-text.ts';
import { treeRows } from '../utils/tree-rows.ts';
import { PatchView } from './patch-view.tsx';

/** One letter per kind, the way `git status` reads; the Chinese label lives in the tooltip. */
export const changeStatus = {
  added: { letter: 'A', label: '新增', tone: 'text-positive' },
  modified: { letter: 'M', label: '修改', tone: 'text-info' },
  deleted: { letter: 'D', label: '删除', tone: 'text-danger' },
  renamed: { letter: 'R', label: '重命名', tone: 'text-warning' },
} satisfies Record<ChangedFile['kind'], { letter: string; label: string; tone: string }>;

export function fileName(file: ChangedFile) {
  return file.fromPath === undefined ? file.path : `${file.fromPath} → ${file.path}`;
}

function CopyablePath({ file }: { file: ChangedFile }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    if (!(await copyText(file.path))) return;
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <button
      type="button"
      onClick={() => {
        void copy();
      }}
      title={copied ? '已复制' : `点击复制路径：${file.path}`}
      aria-label={`点击复制路径：${file.path}`}
      className={`hover:bg-surface -mx-1 min-w-0 flex-1 truncate rounded px-1 py-0.5 text-left text-[13px] focus-visible:-outline-offset-2 ${copied ? 'text-positive' : ''}`}
    >
      <code>{fileName(file)}</code>
    </button>
  );
}

export function LineCounts({ additions, deletions }: Pick<ChangedFile, 'additions' | 'deletions'>) {
  return (
    <span className="flex shrink-0 items-center gap-2 font-mono text-xs">
      <span className="text-positive">+{additions}</span>
      <span className="text-danger">−{deletions}</span>
    </span>
  );
}

/**
 * A batch of changed files. Diffs open in a dialog rather than inline, so the list stays a list —
 * which is where a tree will go later without touching any caller.
 */
export function FileDiffList({ files, onOpen }: { files: readonly ChangedFile[]; onOpen(file: ChangedFile): void }) {
  return (
    <ul aria-label="变更文件" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain p-1.5">
      {files.map((file) => (
        <li key={file.id}>
          <button
            type="button"
            onClick={() => onOpen(file)}
            title={`${changeStatus[file.kind].label} · ${fileName(file)}`}
            className="hover:bg-surface flex min-h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] focus-visible:-outline-offset-2"
          >
            <span aria-hidden="true" className={`w-3 shrink-0 font-mono text-xs font-medium ${changeStatus[file.kind].tone}`}>
              {changeStatus[file.kind].letter}
            </span>
            <code className="min-w-0 flex-1 truncate text-xs">{fileName(file)}</code>
            <LineCounts additions={file.additions} deletions={file.deletions} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The same batch, grouped by directory. Directories start open; collapsing is remembered while mounted. */
export function FileDiffTree({ files, onOpen }: { files: readonly ChangedFile[]; onOpen(file: ChangedFile): void }) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useMemo(
    () =>
      treeRows(
        files,
        (file) => file.path,
        (path) => !collapsed.has(path)
      ),
    [files, collapsed]
  );

  function toggle(path: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }

  return (
    <ul aria-label="变更文件" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain p-1.5">
      {rows.map((row) => (
        <li key={row.path}>
          {row.kind === 'dir' ? (
            <button
              type="button"
              onClick={() => toggle(row.path)}
              aria-expanded={!collapsed.has(row.path)}
              title={row.path}
              style={{ paddingLeft: row.depth * 12 + 8 }}
              className="hover:bg-surface flex min-h-8 w-full min-w-0 items-center gap-1.5 rounded-lg pr-2 text-left text-[13px] focus-visible:-outline-offset-2"
            >
              <ChevronRight
                size={14}
                aria-hidden="true"
                className={`text-muted shrink-0 motion-safe:transition-transform ${collapsed.has(row.path) ? '' : 'rotate-90'}`}
              />
              <code className="min-w-0 flex-1 truncate text-xs">{row.name}</code>
              <span className="text-muted shrink-0 font-mono text-[11px]">{row.files}</span>
            </button>
          ) : (
            row.item && (
              <button
                type="button"
                onClick={() => row.item && onOpen(row.item)}
                title={`${changeStatus[row.item.kind].label} · ${fileName(row.item)}`}
                style={{ paddingLeft: row.depth * 12 + 24 }}
                className="hover:bg-surface flex min-h-8 w-full min-w-0 items-center gap-2 rounded-lg py-1 pr-2 text-left text-[13px] focus-visible:-outline-offset-2"
              >
                <span aria-hidden="true" className={`w-3 shrink-0 font-mono text-xs font-medium ${changeStatus[row.item.kind].tone}`}>
                  {changeStatus[row.item.kind].letter}
                </span>
                <code className="min-w-0 flex-1 truncate text-xs">{row.item.path.split('/').pop()}</code>
                <LineCounts additions={row.item.additions} deletions={row.item.deletions} />
              </button>
            )
          )}
        </li>
      ))}
    </ul>
  );
}

type FilePatchData = { text: string } | { error: string };

function hasHunks(patch: string) {
  return patch
    .split(/\r?\n/)
    .slice(2)
    .some((line) => line.startsWith('@@'));
}

/** One file's diff, as large as the window allows, with the batch's neighbours one click away. */
export function DiffDialog({
  api,
  taskId,
  changesId,
  files,
  index,
  onIndex,
  onClose,
}: {
  api: WorkbenchApi;
  taskId: string;
  changesId: string;
  files: readonly ChangedFile[];
  /** Which file is open; `null` keeps the dialog closed. */
  index: number | null;
  onIndex(index: number): void;
  onClose(): void;
}) {
  const file = index === null ? undefined : files[index];
  const [patch, setPatch] = useState<FilePatchData | undefined>(undefined);

  // Loaded per opening: one diff at a time, so a large batch costs nothing until it is read.
  useEffect(() => {
    if (!file) return;
    let active = true;
    setPatch(undefined);
    api.getChangeDiff(taskId, changesId, file.id).then(
      (text) => {
        if (active) setPatch({ text });
      },
      (cause) => {
        if (active) setPatch({ error: errorText(cause, '无法读取变更。') });
      }
    );
    return () => {
      active = false;
    };
  }, [api, taskId, changesId, file?.id]);

  return (
    <Dialog.Root
      open={file !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="bg-overlay fixed inset-0 z-20" />
        <Dialog.Content className="border-line bg-canvas fixed inset-0 z-30 m-auto flex h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-5xl flex-col overflow-hidden rounded-xl border shadow-xl outline-none">
          <header className="border-line flex shrink-0 items-center gap-x-2 border-b px-3 py-2">
            <Dialog.Title className="sr-only">{file ? fileName(file) : '文件差异'}</Dialog.Title>
            <Dialog.Description className="sr-only">本轮变更中该文件的逐行差异。</Dialog.Description>
            {file && (
              <>
                <span
                  className={`shrink-0 font-mono text-xs font-medium ${changeStatus[file.kind].tone}`}
                  title={changeStatus[file.kind].label}
                >
                  {changeStatus[file.kind].letter}
                </span>
                <CopyablePath file={file} />
                <LineCounts additions={file.additions} deletions={file.deletions} />
              </>
            )}
            <div className="ml-2 flex shrink-0 items-center gap-0.5">
              <Button
                variant="ghost"
                size="sm"
                icon={<ChevronLeft />}
                aria-label="上一个文件"
                title="上一个文件"
                disabled={!index}
                onClick={() => {
                  if (index) onIndex(index - 1);
                }}
              />
              <Button
                variant="ghost"
                size="sm"
                icon={<ChevronRight />}
                aria-label="下一个文件"
                title="下一个文件"
                disabled={index === null || index >= files.length - 1}
                onClick={() => {
                  if (index !== null) onIndex(index + 1);
                }}
              />
              <Dialog.Close asChild>
                <Button variant="ghost" size="sm" icon={<X />} aria-label="关闭" title="关闭（Esc）" />
              </Dialog.Close>
            </div>
          </header>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {!patch ? (
              <p role="status" className="text-muted px-4 py-6 text-sm">
                正在读取变更…
              </p>
            ) : 'error' in patch ? (
              <p role="alert" className="text-danger px-4 py-6 text-sm wrap-anywhere">
                {patch.error}
              </p>
            ) : hasHunks(patch.text) ? (
              <PatchView patch={patch.text} path={file?.path} className="min-h-0 flex-1" />
            ) : (
              <p className="text-muted px-4 py-6 text-sm">无文本差异</p>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
