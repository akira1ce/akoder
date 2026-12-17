import { useEffect, useState } from 'react';
import type { SkillsView, WorkbenchApi } from '../../../../shared/workbench.ts';
import { CopyButton } from '../../../components/copy-button.tsx';
import { errorText } from '../../../error-text.ts';

export function SkillsSettingsPage({ api }: { api: WorkbenchApi }) {
  const [view, setView] = useState<SkillsView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api.listSkills().then(
      (result) => {
        if (active) setView(result);
      },
      (cause) => {
        if (active) setError(errorText(cause, '无法读取技能列表。'));
      }
    );
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <section aria-labelledby="settings-skills" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="settings-skills" className="text-lg font-semibold tracking-tight">
          技能
        </h2>
        {view && <span className="text-muted text-xs tabular-nums">{view.skills.length} 个</span>}
      </div>
      <p className="text-muted mt-1 text-[13px] leading-5">
        任务匹配到描述时，agent 会用 <code>read</code> 打开对应的 <code>SKILL.md</code>
        ，不需要手动选择。这里只读取目录，删掉文件夹即可停用。
      </p>
      {view && (
        <code className="text-muted mt-1 block truncate text-xs" title={view.directory}>
          {view.directory}
        </code>
      )}

      {error && (
        <p role="alert" className="text-danger mt-5 text-sm wrap-anywhere">
          {error}
        </p>
      )}
      {!view && !error && (
        <p role="status" className="text-muted mt-5 text-sm">
          正在读取技能…
        </p>
      )}

      {view?.problems.length ? (
        <ul aria-label="无法读取的文件" className="border-line bg-danger-soft text-danger mt-4 space-y-1 rounded-lg border p-3 text-xs">
          {view.problems.map((problem) => (
            <li key={problem} className="wrap-anywhere">
              {problem}
            </li>
          ))}
        </ul>
      ) : null}

      {view && view.skills.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {view.skills.map((skill) => (
            <li key={skill.path} className="border-line rounded-xl border px-3 py-2.5">
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate text-[13px] font-medium">{skill.name}</code>
                <CopyButton text={skill.path} label="复制路径" className="text-muted shrink-0" />
              </div>
              <p className="text-muted mt-1 line-clamp-2 text-xs leading-5">{skill.description}</p>
              <code className="text-muted mt-1 block truncate text-[11px]" title={skill.path}>
                {skill.path}
              </code>
            </li>
          ))}
        </ul>
      )}

      {view && view.skills.length === 0 && (
        <p role="status" className="text-muted mt-4 text-sm">
          这个目录里还没有技能。
        </p>
      )}
    </section>
  );
}
