import { X } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '../../../components/button.tsx';
import { useWorkbench, workbenchActions, type Notice } from '../store.ts';

const labels = {
  done: { text: '已完成', dot: 'bg-positive', color: 'text-positive' },
  failed: { text: '出错', dot: 'bg-danger', color: 'text-danger' },
  approval: { text: '等待确认', dot: 'bg-warning', color: 'text-warning' },
} as const;

function NoticeCard({ notice }: { notice: Notice }) {
  const style = labels[notice.kind];
  const dismiss = () => workbenchActions.dismissNotice(notice.id);

  useEffect(() => {
    const timer = window.setTimeout(dismiss, 8000);
    return () => window.clearTimeout(timer);
  }, [notice.id]);

  return (
    <div role="status" className="border-line bg-canvas pointer-events-auto flex items-start gap-2 rounded-xl border p-2.5 shadow-lg">
      <span className={`mt-2 size-1.5 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
      <button
        type="button"
        className="hover:bg-surface min-w-0 flex-1 rounded-md px-1 py-0.5 text-left"
        onClick={() => workbenchActions.select({ kind: 'session', id: notice.taskId })}
      >
        <span className="block truncate text-sm font-medium">{notice.title}</span>
        <span className={`text-xs ${style.color}`}>{style.text}</span>
      </button>
      <Button variant="ghost" size="sm" icon={<X className="size-3.5" />} aria-label="关闭提示" onClick={dismiss} />
    </div>
  );
}

/** Background sessions that finished or need approval while another session was open. */
export function TaskNotices() {
  const notices = useWorkbench((state) => state.notices);
  if (!notices.length) return null;
  return (
    <div
      aria-label="后台会话提示"
      className="pointer-events-none fixed right-4 bottom-4 z-40 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {notices.map((notice) => (
        <NoticeCard key={notice.id} notice={notice} />
      ))}
    </div>
  );
}
