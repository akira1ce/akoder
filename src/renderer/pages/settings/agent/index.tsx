import { FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AgentPrompt, WorkbenchApi } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { errorText } from '../../../error-text.ts';

const field = 'min-h-9 w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted';

function sizeLabel(content: string) {
  const bytes = new TextEncoder().encode(content).length;
  return `${content.length.toLocaleString()} 个字符 · ${(bytes / 1024).toFixed(1)} KB`;
}

export function AgentSettingsPage({ api }: { api: WorkbenchApi }) {
  const [saved, setSaved] = useState<AgentPrompt | null>(null);
  const [draft, setDraft] = useState({ name: '', description: '', content: '' });
  const [state, setState] = useState<{ kind: 'idle' | 'saving' } | { kind: 'error'; message: string }>({ kind: 'idle' });
  const [loadError, setLoadError] = useState<string | null>(null);
  const saving = state.kind === 'saving';
  const dirty = saved !== null && (draft.name !== saved.name || draft.description !== saved.description || draft.content !== saved.content);

  useEffect(() => {
    let active = true;
    void api.getAgentPrompt().then(
      (prompt) => {
        if (!active) return;
        setSaved(prompt);
        setDraft({ name: prompt.name || '默认 Agent', description: prompt.description, content: prompt.content });
      },
      (cause) => {
        if (active) setLoadError(errorText(cause, '无法读取系统提示词。'));
      }
    );
    return () => {
      active = false;
    };
  }, [api]);

  function update(next: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...next }));
    if (state.kind === 'error') setState({ kind: 'idle' });
  }

  async function save() {
    if (saving || !dirty) return;
    setState({ kind: 'saving' });
    try {
      const prompt = await api.saveAgentPrompt(draft);
      setSaved(prompt);
      setDraft({ name: prompt.name, description: prompt.description, content: prompt.content });
      setState({ kind: 'idle' });
    } catch (cause) {
      setState({ kind: 'error', message: errorText(cause, '无法保存系统提示词。') });
    }
  }

  if (loadError)
    return (
      <p role="alert" className="text-danger mx-auto mt-8 max-w-3xl text-sm wrap-anywhere">
        {loadError}
      </p>
    );

  return (
    <section aria-labelledby="settings-agent" className="mx-auto flex min-h-full w-full max-w-3xl flex-col py-5 sm:py-7">
      <h2 id="settings-agent" className="text-lg font-semibold tracking-tight">
        系统提示词
      </h2>
      <p className="text-muted mt-1 text-[13px] leading-5">
        追加在所有会话的系统提示之后；工作区里的 <code>AGENTS.md</code> 也会一起加载。新会话立即生效，空闲会话在下一条消息前重建。
      </p>

      <form
        className="mt-5 flex min-h-0 flex-1 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={saving} className="flex min-h-0 flex-1 flex-col gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            名称{' '}
            <span aria-hidden="true" className="text-danger">
              *
            </span>
            <input
              className={field}
              value={draft.name}
              required
              maxLength={80}
              placeholder="默认 Agent"
              onChange={(event) => update({ name: event.target.value })}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            说明
            <input
              className={field}
              value={draft.description}
              maxLength={200}
              placeholder="对所有会话生效的通用指令"
              onChange={(event) => update({ description: event.target.value })}
            />
          </label>
          <label className="flex min-h-0 flex-1 flex-col gap-1.5 text-sm font-medium">
            正文
            <textarea
              value={draft.content}
              spellCheck={false}
              placeholder="例如：回答一律使用中文；修改代码前先读相关文件……"
              onChange={(event) => update({ content: event.target.value })}
              className="border-line bg-canvas placeholder:text-muted focus:border-focus min-h-[22rem] flex-1 resize-none overflow-y-auto rounded-lg border px-3 py-2 font-mono text-[13px] leading-6 outline-none placeholder:font-sans placeholder:text-sm"
            />
          </label>
          <div className="text-muted flex items-center justify-between gap-3 text-xs">
            <Button
              variant="ghost"
              size="sm"
              icon={<FolderOpen />}
              className="min-w-0 justify-start px-1.5 font-normal"
              title="在访达中显示 AGENTS.md"
              onClick={() => {
                void api.revealAgentPrompt().catch(() => {});
              }}
            >
              <code className="min-w-0 truncate">{saved?.path ?? 'AGENTS.md'}</code>
            </Button>
            <span className="shrink-0 tabular-nums">{sizeLabel(draft.content)}</span>
          </div>
          {state.kind === 'error' && (
            <p role="alert" className="text-danger text-sm wrap-anywhere">
              {state.message}
            </p>
          )}
        </fieldset>
        <div className="flex items-center justify-end gap-2 pt-4">
          <Button
            variant="outline"
            disabled={saving || !dirty}
            onClick={() => saved && setDraft({ name: saved.name, description: saved.description, content: saved.content })}
          >
            取消
          </Button>
          <Button htmlType="submit" disabled={saving || !dirty}>
            {saving ? '保存中…' : '保存并覆盖 AGENTS.md'}
          </Button>
        </div>
      </form>
    </section>
  );
}
