import { ArrowUpRight } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import icon from '../../../../../build/icon.png';
import type { AppInfo, WorkbenchApi } from '@/shared/workbench.ts';
import { errorText } from '@render/error-text.ts';

const links = [
  ['GitHub 仓库', 'https://github.com/akira1ce/akoder'],
  ['问题反馈', 'https://github.com/akira1ce/akoder/issues'],
  ['Pi SDK', 'https://github.com/earendil-works/pi'],
] as const;

const grid = 'border-line bg-line grid gap-px overflow-hidden rounded-xl border';

function Spec({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-surface px-4 py-3">
      <dt className="text-muted font-mono text-[10px] tracking-[0.14em] uppercase">{label}</dt>
      <dd className="mt-1 text-[13px] font-medium tabular-nums">{children ?? <span className="text-muted font-normal">…</span>}</dd>
    </div>
  );
}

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
    <section aria-labelledby="settings-about" className="mx-auto w-full max-w-3xl py-6 sm:py-8">
      <header className="flex items-center gap-4">
        <img src={icon} alt="" className="border-line size-14 shrink-0 rounded-2xl border" />
        <div className="min-w-0">
          <h2 id="settings-about" className="text-2xl font-semibold tracking-tight">
            Akoder
          </h2>
          <p className="text-muted mt-1 text-[13px] leading-5">本地 AI 编程工作台 —— 用自己的模型，改自己的文件，跑自己的命令。</p>
        </div>
      </header>

      <dl className={`${grid} mt-7 grid-cols-3`}>
        <Spec label="版本">{info ? `v${info.version}` : null}</Spec>
        <Spec label="作者">akira1ce</Spec>
        <Spec label="许可证">MIT</Spec>
      </dl>

      <h3 className="text-muted mt-7 font-mono text-[10px] tracking-[0.14em] uppercase">运行环境</h3>
      <dl className={`${grid} mt-2 grid-cols-3`}>
        <Spec label="Electron">{info?.electron}</Spec>
        <Spec label="Chromium">{info?.chrome}</Spec>
        <Spec label="Node.js">{info?.node}</Spec>
      </dl>

      <ul className="border-line divide-line divide-y mt-7 overflow-hidden rounded-xl border">
        {links.map(([label, href]) => (
          <li key={href}>
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="hover:bg-surface group flex items-center justify-between gap-3 px-4 py-3 text-[13px] focus-visible:-outline-offset-2"
            >
              <span className="font-medium">{label}</span>
              <span className="text-muted flex min-w-0 items-center gap-1 font-mono text-[11px]">
                <span className="truncate">{href.replace('https://', '')}</span>
                <ArrowUpRight size={13} aria-hidden="true" className="shrink-0" />
              </span>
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
