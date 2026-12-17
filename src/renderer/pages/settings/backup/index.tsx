import { useEffect, useState } from 'react';
import type { BackupSummary, WorkbenchApi } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { errorText } from '../../../error-text.ts';
import { applyAppearance, applyTheme } from '../../../theme.ts';

const field = 'min-h-9 w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted';

function summaryLines(summary: BackupSummary) {
  return [
    `${summary.providers} 个模型供应商（其中 ${summary.keys} 个带 API Key）`,
    summary.appearance ? '界面字体与代码字体' : null,
    summary.theme ? '主题' : null,
  ].filter(Boolean) as string[];
}

export function BackupSettingsPage({ api }: { api: WorkbenchApi }) {
  const [includeKeys, setIncludeKeys] = useState(false);
  const [exported, setExported] = useState<string | null>(null);
  const [picked, setPicked] = useState<BackupSummary | null>(null);
  const [applied, setApplied] = useState(false);
  const [busy, setBusy] = useState<'export' | 'pick' | 'apply' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: 'export' | 'pick' | 'apply', action: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(errorText(cause, '操作失败。'));
    } finally {
      setBusy(null);
    }
  }

  function pick() {
    void run('pick', async () => {
      const summary = await api.pickBackup();
      if (summary) {
        setApplied(false);
        setPicked(summary);
      }
    });
  }

  function apply() {
    void run('apply', async () => {
      await api.applyBackup();
      // The settings that just changed live in the main process; re-read them, then reload the window.
      const state = await api.getState();
      applyAppearance(state.appearance);
      applyTheme(state.theme);
      setApplied(true);
      setPicked(null);
      location.reload();
    });
  }

  return (
    <section aria-labelledby="settings-backup" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
      <h2 id="settings-backup" className="text-lg font-semibold tracking-tight">
        备份与迁移
      </h2>
      <p className="text-muted mt-1 text-[13px] leading-5">
        把模型供应商、外观和用户名导出成一个 JSON 文件，换机器或重装后导入即可。MCP 服务器、系统提示词、会话历史和工作区不在备份里。
      </p>

      <div className="mt-5 grid gap-4">
        <div className="border-line bg-surface rounded-xl border p-4">
          <h3 className="text-sm font-semibold">导出</h3>
          <label className="mt-3 flex items-start gap-2.5 text-[13px]">
            <input
              type="checkbox"
              className="accent-accent mt-0.5 size-4"
              checked={includeKeys}
              onChange={(event) => {
                setIncludeKeys(event.target.checked);
                setExported(null);
              }}
            />
            <span>
              一并导出 API Key
              <span className="text-muted mt-0.5 block text-xs leading-5">
                导出的密钥是明文。文件以仅本人可读（0600）的权限写入，但请勿放进仓库或网盘。
              </span>
            </span>
          </label>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              disabled={busy !== null}
              onClick={() => {
                void run('export', async () => {
                  const path = await api.exportBackup(includeKeys);
                  if (path) setExported(path);
                });
              }}
            >
              {busy === 'export' ? '导出中…' : '导出设置…'}
            </Button>
            {exported && <span className="text-positive text-xs wrap-anywhere">已导出到 {exported}</span>}
          </div>
        </div>

        <div className="border-line bg-surface rounded-xl border p-4">
          <h3 className="text-sm font-semibold">导入</h3>
          <p className="text-muted mt-1 text-[13px] leading-5">
            导入会覆盖当前的供应商列表和外观设置 —— 先选文件看一眼会导入什么。MCP 与系统提示词不受影响。
          </p>
          <div className="mt-4">
            <Button variant="outline" disabled={busy !== null} onClick={pick}>
              {busy === 'pick' ? '读取中…' : '选择备份文件…'}
            </Button>
          </div>

          {picked && (
            <div className="border-line bg-canvas mt-4 rounded-lg border p-3">
              <p className="text-[13px] font-medium">这个文件包含</p>
              <ul className="text-muted mt-1.5 space-y-0.5 text-[13px]">
                {summaryLines(picked).map((line) => (
                  <li key={line}>· {line}</li>
                ))}
              </ul>
              {picked.keys === 0 && picked.providers > 0 && (
                <p className="text-warning mt-2 text-xs">备份里没有 API Key，导入后需要在「模型供应商」里重新填写。</p>
              )}
              <p className="text-muted mt-2 text-xs wrap-anywhere break-all">
                {picked.path}
                {picked.exportedAt && ` · 导出于 ${new Date(picked.exportedAt).toLocaleString()}`}
              </p>
              <div className="mt-3 flex items-center gap-2">
                <Button type="error" disabled={busy !== null} onClick={apply}>
                  {busy === 'apply' ? '导入中…' : '确认导入并覆盖'}
                </Button>
                <Button variant="outline" disabled={busy !== null} onClick={() => setPicked(null)}>
                  取消
                </Button>
              </div>
            </div>
          )}

          {applied && <p className="text-positive mt-3 text-sm">已导入，正在重新载入…</p>}
          {error && (
            <p role="alert" className="text-danger mt-3 text-sm wrap-anywhere">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
