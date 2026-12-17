import { useEffect, useState } from 'react';
import type { WorkbenchApi, WorkbenchAppearance } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { errorText } from '../../../error-text.ts';
import { applyAppearance, useTheme } from '../../../theme.ts';

const field = 'min-h-9 w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs placeholder:text-muted';

const sansDefault = "Inter, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif";
const monoDefault = "'IBM Plex Mono', 'SFMono-Regular', Consolas, monospace";

const themeOptions = [
  ['light', '浅色'],
  ['dark', '深色'],
  ['system', '跟随系统'],
] as const;

export function AppearanceSettingsPage({ api }: { api: WorkbenchApi }) {
  const { mode, select } = useTheme();
  const [draft, setDraft] = useState<WorkbenchAppearance>({ fontFamily: '', monoFontFamily: '' });
  const [saved, setSaved] = useState<WorkbenchAppearance | null>(null);
  const [state, setState] = useState<{ kind: 'idle' | 'saving' } | { kind: 'error'; message: string }>({ kind: 'idle' });
  const saving = state.kind === 'saving';
  const dirty = saved !== null && (draft.fontFamily !== saved.fontFamily || draft.monoFontFamily !== saved.monoFontFamily);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const state = await api.getState();
        if (!active) return;
        setSaved(state.appearance);
        setDraft(state.appearance);
      } catch (cause) {
        if (active) setState({ kind: 'error', message: errorText(cause, '无法读取外观设置。') });
      }
    })();
    return () => {
      active = false;
    };
  }, [api]);

  function update(next: Partial<WorkbenchAppearance>) {
    setDraft((current) => ({ ...current, ...next }));
    if (state.kind === 'error') setState({ kind: 'idle' });
  }

  async function save(appearance: WorkbenchAppearance) {
    if (saving) return;
    setState({ kind: 'saving' });
    try {
      const next = await api.saveAppearance(appearance);
      applyAppearance(next);
      setSaved(next);
      setDraft(next);
      setState({ kind: 'idle' });
    } catch (cause) {
      setState({ kind: 'error', message: errorText(cause, '无法保存外观设置。') });
    }
  }

  return (
    <section aria-labelledby="settings-appearance" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
      <h2 id="settings-appearance" className="text-lg font-semibold tracking-tight">
        外观
      </h2>
      <p className="text-muted mt-1 text-[13px] leading-5">留空则使用内置字体；可以填多个字体名，用逗号分隔。</p>
      <form
        className="mt-5 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save(draft);
        }}
      >
        <fieldset className="grid gap-1.5 text-sm font-medium">
          <legend className="mb-1.5">主题</legend>
          <div role="radiogroup" aria-label="主题" className="bg-surface flex w-fit items-center rounded-lg p-0.5 text-xs">
            {themeOptions.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => select(value)}
                className="text-muted aria-checked:bg-canvas aria-checked:text-ink rounded-md px-3 py-1 aria-checked:shadow-xs"
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1.5 text-sm font-medium">
          界面字体
          <input
            className={field}
            value={draft.fontFamily}
            placeholder={sansDefault}
            spellCheck={false}
            onChange={(event) => update({ fontFamily: event.target.value })}
          />
        </label>
        <p className="text-muted -mt-2 text-xs leading-5">
          强烈推荐{' '}
          <a
            href="https://github.com/lxgw/LxgwWenkai"
            target="_blank"
            rel="noreferrer"
            className="text-focus font-medium underline underline-offset-2"
          >
            霞鹜文楷（LXGW WenKai）
          </a>
          ：免费开源的中文字体，中英混排更耐看。装好后在这里填 <code className="font-mono">'LXGW WenKai'</code>。
        </p>
        <label className="grid gap-1.5 text-sm font-medium">
          代码字体
          <input
            className={field}
            value={draft.monoFontFamily}
            placeholder={monoDefault}
            spellCheck={false}
            onChange={(event) => update({ monoFontFamily: event.target.value })}
          />
        </label>
        <div className="border-line bg-surface rounded-xl border p-4">
          <p className="text-sm">界面字体预览 · The quick brown fox 跳过了懒狗</p>
          <pre className="text-muted mt-2 overflow-x-auto font-mono text-xs">const answer = 42 // 代码字体预览</pre>
        </div>
        {state.kind === 'error' && (
          <p role="alert" className="text-danger text-sm wrap-anywhere">
            {state.message}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button htmlType="submit" disabled={saving || !dirty}>
            {saving ? '保存中…' : '保存'}
          </Button>
          <Button
            variant="outline"
            disabled={saving || !saved || (!saved.fontFamily && !saved.monoFontFamily)}
            onClick={() => {
              void save({ ...draft, fontFamily: '', monoFontFamily: '' });
            }}
          >
            恢复默认
          </Button>
        </div>
      </form>
    </section>
  );
}
