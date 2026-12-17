import * as Collapsible from '@animate-ui/react/primitives/radix-ui/collapsible';
import {
  ChevronRight,
  FilePenLine,
  FilePlus2,
  FileSearch,
  FileText,
  FolderInput,
  FolderOpen,
  GitBranch,
  Search,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import { CopyButton } from '../../../components/copy-button.tsx';
import { toolName, toolStatus } from '../utils/constant.ts';
import type { ToolActivity, ToolGroup } from '../types.ts';

const icons = {
  read: FileText,
  write: FilePlus2,
  edit: FilePenLine,
  delete: Trash2,
  move: FolderInput,
  bash: Terminal,
  git: GitBranch,
  grep: Search,
  find: FileSearch,
  ls: FolderOpen,
} as const;

const dots = {
  running: 'bg-accent',
  done: 'bg-positive',
  error: 'bg-danger',
} as const;

function ToolIcon({ name }: { name: string }) {
  const Icon = icons[name as keyof typeof icons] ?? Wrench;
  return <Icon size={14} aria-hidden="true" className="text-muted shrink-0" />;
}

/** `.` as a search root says nothing; a command or a file path does. */
function detailOf(item: ToolActivity) {
  return item.path && item.path !== '.' ? item.path : null;
}

function RowHead({
  item,
  active,
  label,
  showStatus = true,
}: {
  item: ToolActivity;
  active: boolean;
  label?: string;
  showStatus?: boolean;
}) {
  const state = !active && item.status === 'running' ? 'error' : item.status;
  const status = toolStatus[state];
  // A group header names the batch, not the first call inside it.
  const detail = label ? null : detailOf(item);
  return (
    <>
      <ChevronRight className="text-muted size-3.5 shrink-0 group-data-[state=open]/row:rotate-90 motion-safe:transition-transform" />
      {label ? null : <ToolIcon name={item.name} />}
      <span className="shrink-0 font-medium">{label ?? toolName.get(item.name) ?? item.name}</span>
      {detail && (
        <code title={detail.length > 28 ? detail : undefined} className="text-muted min-w-0 truncate font-mono text-xs">
          {detail}
        </code>
      )}
      {showStatus && (
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-xs">
          <span className={`size-1.5 rounded-full ${dots[state]}`} aria-hidden="true" />
          <span className={status.color}>{status.label}</span>
        </span>
      )}
    </>
  );
}

function ToolOutput({ item, active }: { item: ToolActivity; active: boolean }) {
  const output = item.text || (active && item.status === 'running' ? '正在执行工具…' : '无工具输出');
  return (
    <div className="pt-2 pr-3 pb-2 pl-9">
      <div className="group/output border-line bg-surface relative overflow-hidden rounded-lg border">
        {item.text && (
          <CopyButton
            text={item.text}
            label="复制工具输出"
            className="bg-surface text-muted absolute top-1 right-1 z-10 group-focus-within/output:opacity-100 group-hover/output:opacity-100 [@media(hover:hover)]:opacity-0"
          />
        )}
        {/* No wrapping: a command's output keeps its own line breaks, and long lines scroll sideways. */}
        <pre
          tabIndex={0}
          className="max-h-[min(28rem,50vh)] overflow-auto py-2.5 pr-10 pl-3 text-xs leading-6 whitespace-pre focus-visible:-outline-offset-2"
        >
          {output}
        </pre>
      </div>
    </div>
  );
}

function ToolRow({ item, active, className = '' }: { item: ToolActivity; active: boolean; className?: string }) {
  return (
    <Collapsible.Root asChild>
      <li className={`min-w-0 ${className}`}>
        <Collapsible.Trigger className="group/row hover:bg-surface flex min-h-8 w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] focus-visible:-outline-offset-2">
          <RowHead item={item} active={active} />
        </Collapsible.Trigger>
        <Collapsible.Content className="overflow-hidden">
          <ToolOutput item={item} active={active} />
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  );
}

export function ToolCallGroup({ group }: { group: ToolGroup }) {
  const { tools, active } = group;
  if (tools.length === 1) return <ToolRow item={tools[0]} active={active} />;
  const failed = tools.filter((item) => item.status === 'error').length;

  return (
    <Collapsible.Root asChild>
      <li className="border-line bg-canvas min-w-0 overflow-hidden rounded-xl border">
        <Collapsible.Trigger className="group/row hover:bg-surface flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] focus-visible:-outline-offset-2">
          <RowHead item={tools[0]} active={active} label={`执行工具 ${tools.length} 次`} showStatus={false} />
          {failed > 0 && <span className="text-danger ml-auto shrink-0 text-xs">{failed} 个未完成</span>}
        </Collapsible.Trigger>
        <Collapsible.Content className="overflow-hidden">
          {/* No `overscroll-y-contain` here: it would stop the wheel at the list's edge instead of
              handing the rest of the gesture to the conversation scroll container behind it. */}
          <ol aria-label="全部工具调用" className="border-line max-h-[min(40rem,70vh)] overflow-y-auto border-t">
            {tools.map((item) => (
              <ToolRow key={item.id} item={item} active={active} className="border-line border-b last:border-b-0" />
            ))}
          </ol>
        </Collapsible.Content>
      </li>
    </Collapsible.Root>
  );
}
