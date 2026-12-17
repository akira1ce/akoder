import { useEffect, useState } from 'react';
import type { WorkbenchApi } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { errorText } from '../../../error-text.ts';
import { useWorkbench, workbenchActions } from '../../workbench/store.ts';

const field = 'min-h-9 w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted';

export function ProfileSettingsPage({ api }: { api: WorkbenchApi }) {
  const user = useWorkbench((state) => state.user);
  const [draft, setDraft] = useState(user);
  const [state, setState] = useState<{ kind: 'idle' | 'saving' } | { kind: 'error'; message: string }>({ kind: 'idle' });
  const [saved, setSaved] = useState<string | null>(null);
  const saving = state.kind === 'saving';
  const dirty = draft !== user;

  useEffect(() => {
    setDraft(user);
  }, [user]);

  async function save() {
    if (saving || !dirty) return;
    setState({ kind: 'saving' });
    try {
      const result = await api.saveProfile(draft);
      workbenchActions.setUser(result.user);
      setDraft(result.user);
      setSaved(result.user);
      setState({ kind: 'idle' });
    } catch (cause) {
      setState({ kind: 'error', message: errorText(cause, '无法保存用户名。') });
    }
  }

  return (
    <section aria-labelledby="settings-profile" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
      <h2 id="settings-profile" className="text-lg font-semibold tracking-tight">
        个人资料
      </h2>
      <p className="text-muted mt-1 text-[13px] leading-5">显示在侧栏底部；留空则使用系统账号名。</p>
      <form
        className="mt-5 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="grid gap-1.5 text-sm font-medium">
          你的名字
          <input
            className={field}
            value={draft}
            maxLength={40}
            placeholder="留空使用系统账号名"
            onChange={(event) => {
              setDraft(event.target.value);
              if (state.kind === 'error') setState({ kind: 'idle' });
            }}
          />
        </label>
        {state.kind === 'error' && (
          <p role="alert" className="text-danger text-sm wrap-anywhere">
            {state.message}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button htmlType="submit" disabled={saving || !dirty}>
            {saving ? '保存中…' : '保存'}
          </Button>
          {saved && !dirty && <span className="text-positive text-xs">已保存</span>}
        </div>
      </form>
    </section>
  );
}
