import { useEffect, useState } from 'react';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router';
import type { WorkbenchApi } from '@/shared/workbench.ts';
import { Button } from '@render/components/button.tsx';
import { errorText } from '@render/error-text.ts';
import { SettingsLayout } from '@render/pages/settings/layout.tsx';
import { AboutSettingsPage } from '@render/pages/settings/about/index.tsx';
import { AgentSettingsPage } from '@render/pages/settings/agent/index.tsx';
import { AppearanceSettingsPage } from '@render/pages/settings/appearance/index.tsx';
import { BackupSettingsPage } from '@render/pages/settings/backup/index.tsx';
import { ProfileSettingsPage } from '@render/pages/settings/profile/index.tsx';
import { McpSettingsPage } from '@render/pages/settings/mcp/index.tsx';
import { SkillsSettingsPage } from '@render/pages/settings/skills/index.tsx';
import { ProviderSettingsPage } from '@render/pages/settings/provider/index.tsx';
import { setProviders } from '@render/pages/settings/store.ts';
import { applyAppearance, currentTheme } from '@render/theme.ts';
import { WorkbenchPage } from '@render/pages/workbench/page.tsx';
import { workbenchActions } from '@render/pages/workbench/store.ts';

type Startup = { kind: 'loading' | 'ready' } | { kind: 'error'; message: string };

export function App({ api }: { api?: WorkbenchApi }) {
  const [startup, setStartup] = useState<Startup>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!api) return;

    let mounted = true;
    let unsubscribe: (() => void) | undefined;
    async function load(bridge: WorkbenchApi) {
      try {
        unsubscribe = bridge.onTaskUpdate((view) => {
          if (mounted) workbenchActions.receiveTask(view);
        });
        const state = await bridge.getState();
        if (!mounted) return;

        workbenchActions.load(state);
        applyAppearance(state.appearance);
        setProviders(state.providers);
        setStartup({ kind: 'ready' });
      } catch (cause) {
        if (mounted) setStartup({ kind: 'error', message: errorText(cause, '无法打开工作台。') });
      }
    }
    void load(api);
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [api, attempt]);

  useEffect(() => {
    void api?.setTheme(currentTheme()).catch(() => {});
  }, [api]);

  if (!api || startup.kind !== 'ready') {
    return (
      <main className="grid h-dvh place-items-center overflow-y-auto px-4 py-6">
        <div className="w-full max-w-96 text-center">
          {!api ? (
            <p role="alert" className="text-danger text-sm leading-6">
              无法连接到桌面进程。请在 Akoder 桌面应用中打开工作台。
            </p>
          ) : startup.kind === 'error' ? (
            <>
              <p role="alert" className="text-danger text-sm leading-6 wrap-anywhere">
                {startup.message}
              </p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => {
                  setStartup({ kind: 'loading' });
                  setAttempt((current) => current + 1);
                }}
              >
                重试
              </Button>
            </>
          ) : (
            <p role="status" className="text-muted text-sm">
              正在打开工作台…
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<WorkbenchPage api={api} />} />
        <Route path="/settings" element={<SettingsLayout />}>
          <Route index element={<Navigate to="/settings/appearance" replace />} />
          <Route path="providers" element={<ProviderSettingsPage api={api} />} />
          <Route path="agent" element={<AgentSettingsPage api={api} />} />
          <Route path="appearance" element={<AppearanceSettingsPage api={api} />} />
          <Route path="profile" element={<ProfileSettingsPage api={api} />} />
          <Route path="skills" element={<SkillsSettingsPage api={api} />} />
          <Route path="mcp" element={<McpSettingsPage api={api} />} />
          <Route path="backup" element={<BackupSettingsPage api={api} />} />
          <Route path="about" element={<AboutSettingsPage api={api} />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </MemoryRouter>
  );
}
