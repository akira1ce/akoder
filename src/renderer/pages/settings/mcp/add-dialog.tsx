import * as Dialog from '@animate-ui/react/primitives/radix-ui/dialog';
import { useEffect, useState } from 'react';
import type { McpImportPreview, McpView, WorkbenchApi } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { errorText } from '../../../error-text.ts';

const placeholder = `{
  "mcpServers": {
    "codegraph": {
      "type": "stdio",
      "command": "codegraph",
      "args": ["serve", "--mcp"]
    }
  }
}`;

interface McpAddDialogProps {
  api: WorkbenchApi;
  open: boolean;
  onOpenChange(open: boolean): void;
  onMerged(view: McpView): void;
}

export function McpAddDialog({ api, open, onOpenChange, onMerged }: McpAddDialogProps) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<McpImportPreview | null>(null);
  const [state, setState] = useState<{ kind: 'idle' | 'merging' } | { kind: 'error'; message: string }>({ kind: 'idle' });
  const merging = state.kind === 'merging';

  // The main process owns the parsing, so the preview says exactly what a merge would do.
  useEffect(() => {
    if (!text.trim()) {
      setPreview(null);
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      void api.previewMcp(text).then(
        (result) => {
          if (active) setPreview(result);
        },
        (cause) => {
          if (active) setState({ kind: 'error', message: errorText(cause, '无法解析这段配置。') });
        }
      );
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [api, text]);

  function close() {
    if (merging) return;
    setText('');
    setPreview(null);
    setState({ kind: 'idle' });
    onOpenChange(false);
  }

  async function merge() {
    if (merging || !preview || preview.errors.length || preview.conflicts.length) return;
    setState({ kind: 'merging' });
    try {
      const view = await api.mergeMcp(text);
      setText('');
      setPreview(null);
      setState({ kind: 'idle' });
      onMerged(view);
      onOpenChange(false);
    } catch (cause) {
      setState({ kind: 'error', message: errorText(cause, '无法合并配置。') });
    }
  }

  const blocked = preview !== null && (preview.errors.length > 0 || preview.conflicts.length > 0);
  const ready = preview !== null && !blocked && preview.servers.length > 0;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="bg-overlay fixed inset-0 z-20" />
        <Dialog.Content
          aria-modal="true"
          className="border-line bg-canvas fixed inset-0 z-30 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[560px] flex-col rounded-xl border p-5 shadow-xl sm:p-6"
        >
          <Dialog.Title className="text-base font-semibold">新增 MCP 服务器</Dialog.Title>
          <Dialog.Description className="text-muted mt-2 text-[13px] leading-5">
            粘贴服务器的 <code>mcpServers</code> 配置，只会加进 <code>mcp.json</code>，已有的服务器不动。名字重复时不会合并。
          </Dialog.Description>

          <label className="mt-4 flex min-h-0 flex-col gap-1.5 text-sm font-medium">
            配置
            <textarea
              autoFocus
              value={text}
              spellCheck={false}
              placeholder={placeholder}
              disabled={merging}
              onChange={(event) => {
                setText(event.target.value);
                if (state.kind === 'error') setState({ kind: 'idle' });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && event.metaKey) {
                  event.preventDefault();
                  void merge();
                }
              }}
              className="border-line bg-canvas placeholder:text-muted focus:border-focus h-48 resize-none overflow-y-auto rounded-lg border px-3 py-2 font-mono text-[13px] leading-6 outline-none"
            />
          </label>

          {preview?.errors.length ? (
            <ul aria-label="配置问题" className="border-line bg-danger-soft text-danger mt-3 space-y-1 rounded-lg border p-3 text-xs">
              {preview.errors.map((problem) => (
                <li key={problem} className="wrap-anywhere">
                  {problem}
                </li>
              ))}
            </ul>
          ) : null}

          {preview?.conflicts.length ? (
            <p role="alert" className="border-line bg-danger-soft text-danger mt-3 rounded-lg border p-3 text-xs wrap-anywhere">
              已存在：{preview.conflicts.join('、')}。请先删掉同名服务器，或改个名字再粘贴。
            </p>
          ) : null}

          {preview && preview.servers.length > 0 && (
            <ul aria-label="将新增的服务器" className="mt-3 space-y-1.5">
              {preview.servers.map((server) => {
                const conflict = preview.conflicts.includes(server.name);
                return (
                  <li key={server.name} className="border-line rounded-xl border px-3 py-2">
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate text-[13px] font-medium">{server.name}</code>
                      <span className="bg-accent-soft text-muted shrink-0 rounded-md px-1.5 py-0.5 text-[11px]">{server.kind}</span>
                      <span className={`shrink-0 text-[11px] ${conflict ? 'text-danger' : 'text-muted'}`}>
                        {conflict ? '已存在' : '新增'}
                      </span>
                    </div>
                    <code className="text-muted mt-1 block truncate text-[11px]" title={server.target}>
                      {server.target}
                    </code>
                  </li>
                );
              })}
            </ul>
          )}

          {state.kind === 'error' && (
            <p role="alert" className="text-danger mt-3 text-sm wrap-anywhere">
              {state.message}
            </p>
          )}

          <div className="mt-5 flex items-center justify-between gap-2">
            <span className="text-muted text-xs">⌘↩ 合并</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" disabled={merging} onClick={close}>
                取消
              </Button>
              <Button disabled={!ready || merging} onClick={() => void merge()}>
                {merging ? '合并中…' : '合并'}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
