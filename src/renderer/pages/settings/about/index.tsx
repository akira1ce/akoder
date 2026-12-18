import { useEffect, useState } from 'react';
import type { AppInfo, WorkbenchApi } from '@/shared/workbench.ts';
import { errorText } from '@render/error-text.ts';

const links = [
  ['GitHub 仓库', 'https://github.com/akira1ce/akoder'],
  ['问题反馈', 'https://github.com/akira1ce/akoder/issues'],
  ['Pi SDK', 'https://github.com/earendil-works/pi'],
] as const;

const linkClass = 'text-focus font-medium underline underline-offset-2';

export function AboutSettingsPage({ api }: { api: WorkbenchApi }) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api.getAppInfo().then(
      (result) => {
        if (active) setInfo(result);
      },
      (cause) => {
        if (active) setError(errorText(cause, '无法读取版本信息。'));
      }
    );
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <section aria-labelledby="settings-about" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
      <h2 id="settings-about" className="text-lg font-semibold tracking-tight">
        关于
      </h2>
      <p className="text-muted mt-1 text-[13px] leading-5">本地 AI 编程工作台 —— 用自己的模型，改自己的文件，跑自己的命令。</p>

      <dl className="border-line bg-surface mt-5 grid gap-2 rounded-xl border p-4 text-[13px]">
        {[
          ['名称', 'Akoder'],
          ['版本', info ? `v${info.version}` : null],
          ['作者', 'akira1ce'],
          ['许可证', 'MIT'],
        ].map(([label, value]) => (
          <div key={label} className="grid grid-cols-[5rem_1fr] gap-3">
            <dt className="text-muted">{label}</dt>
            <dd className={value ? 'tabular-nums' : 'text-muted'}>{value ?? '…'}</dd>
          </div>
        ))}
      </dl>

      <div className="border-line bg-surface mt-4 rounded-xl border p-4">
        <h3 className="text-sm font-semibold">运行环境</h3>
        <dl className="mt-3 grid gap-2 text-[13px]">
          {[
            ['Electron', info?.electron],
            ['Chromium', info?.chrome],
            ['Node.js', info?.node],
          ].map(([label, value]) => (
            <div key={label} className="grid grid-cols-[5rem_1fr] gap-3">
              <dt className="text-muted">{label}</dt>
              <dd className="tabular-nums">{value ?? '…'}</dd>
            </div>
          ))}
        </dl>
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {links.map(([label, href]) => (
          <li key={href}>
            <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
              {label}
            </a>
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="text-danger mt-4 text-sm wrap-anywhere">
          {error}
        </p>
      )}
    </section>
  );
}
