import { useEffect, useRef, useState } from 'react';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal, type ITheme } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type { WorkbenchApi } from '@/shared/workbench.ts';
import { errorText } from '@render/error-text.ts';
import { currentTheme, useDarkMode } from '@render/theme.ts';

/** Matches the `<html>` background in index.html, so the shell blends into the panel. */
const palettes: Record<'light' | 'dark', ITheme> = {
  light: {
    background: '#ffffff',
    foreground: '#202023',
    cursor: '#202023',
    selectionBackground: '#dfe3f2',
    black: '#202023',
    red: '#ac263a',
    green: '#217554',
    yellow: '#8a530d',
    blue: '#2859b8',
    magenta: '#8a3fa8',
    cyan: '#157f8f',
    white: '#e5e5e8',
    brightBlack: '#606067',
    brightRed: '#c93450',
    brightGreen: '#2f9c72',
    brightYellow: '#a8680f',
    brightBlue: '#3a6fd8',
    brightMagenta: '#a452c4',
    brightCyan: '#1c9aad',
    brightWhite: '#ffffff',
    scrollbarSliderBackground: 'rgb(32 32 35 / 0.22)',
    scrollbarSliderHoverBackground: 'rgb(32 32 35 / 0.4)',
    scrollbarSliderActiveBackground: 'rgb(32 32 35 / 0.55)',
  },
  dark: {
    background: '#1b1b1f',
    foreground: '#ececf1',
    cursor: '#ececf1',
    selectionBackground: '#3a3a45',
    black: '#1b1b1f',
    red: '#ff8a9c',
    green: '#67d3a5',
    yellow: '#e6b56a',
    blue: '#8db2ff',
    magenta: '#d59bff',
    cyan: '#74d6e6',
    white: '#ececf1',
    brightBlack: '#9a9aa4',
    brightRed: '#ffb0bc',
    brightGreen: '#8ee6c0',
    brightYellow: '#f2cb8c',
    brightBlue: '#aac8ff',
    brightMagenta: '#e5baff',
    brightCyan: '#9ae6f2',
    brightWhite: '#ffffff',
    scrollbarSliderBackground: 'rgb(236 236 241 / 0.22)',
    scrollbarSliderHoverBackground: 'rgb(236 236 241 / 0.4)',
    scrollbarSliderActiveBackground: 'rgb(236 236 241 / 0.55)',
  },
};

/** Terminal output is untrusted: only http(s) links are allowed to leave the app. */
function openExternal(uri: string) {
  try {
    const url = new URL(uri);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    const anchor = document.createElement('a');
    anchor.href = url.href;
    anchor.target = '_blank';
    anchor.rel = 'noreferrer noopener';
    anchor.click();
  } catch {
    // Not a usable URL; ignore it.
  }
}

interface TerminalPanelProps {
  api: WorkbenchApi;
  /** Shell working directory: the workspace of the session showing the panel. */
  cwd: string;
  /** Kept mounted while another tab is in front, so the shell and its scrollback survive. */
  hidden: boolean;
}

export function TerminalPanel({ api, cwd, hidden }: TerminalPanelProps) {
  const host = useRef<HTMLDivElement>(null);
  const terminal = useRef<Terminal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dark = useDarkMode();

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const id = crypto.randomUUID?.() ?? `terminal-${Date.now()}-${Math.random()}`;
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim();
    const pty = new Terminal({
      cursorBlink: true,
      fontSize: 12,
      lineHeight: 1.25,
      fontFamily: family || undefined,
      scrollback: 5000,
      // xterm 6 draws its own scrollbar and takes its width from here; 14px (the default) eats a column.
      overviewRuler: { width: 6 },
      theme: palettes[currentTheme()],
      linkHandler: { activate: (_event, text) => openExternal(text) },
    });
    const fit = new FitAddon();
    pty.loadAddon(fit);
    pty.loadAddon(new WebLinksAddon((_event, uri) => openExternal(uri)));
    pty.open(element);
    fit.fit();
    terminal.current = pty;

    const offData = api.onTerminalData((terminalId, chunk) => {
      if (terminalId === id) pty.write(chunk);
    });
    const offExit = api.onTerminalExit((terminalId) => {
      if (terminalId === id) pty.write('\r\n\x1b[2m[终端已退出]\x1b[0m\r\n');
    });
    const input = pty.onData((data) => {
      void api.writeTerminal(id, data);
    });
    const observer = new ResizeObserver(() => {
      fit.fit();
      void api.resizeTerminal(id, pty.cols, pty.rows);
    });
    observer.observe(element);
    void api.startTerminal(id, cwd, pty.cols, pty.rows).catch((cause) => {
      setError(errorText(cause, '无法打开终端。'));
    });

    return () => {
      observer.disconnect();
      offData();
      offExit();
      input.dispose();
      void api.closeTerminal(id);
      pty.dispose();
      terminal.current = null;
    };
  }, [api, cwd]);

  useEffect(() => {
    if (terminal.current) terminal.current.options.theme = palettes[dark ? 'dark' : 'light'];
  }, [dark]);

  return (
    <section aria-label="终端" className={`${hidden ? 'hidden' : 'flex'} min-h-0 min-w-0 flex-1 flex-col`}>
      <div className="border-line flex shrink-0 items-center gap-x-2 border-b px-3 py-1">
        <code className="text-muted min-w-0 truncate text-[11px]">{cwd}</code>
      </div>
      {error && (
        <p role="alert" className="text-danger px-4 py-3 text-sm wrap-anywhere">
          {error}
        </p>
      )}
      {/* No right padding: xterm's overlay scrollbar sits at the right edge of its host, so any
          inset there reads as a scrollbar floating in the middle of the panel. */}
      <div ref={host} className="min-h-0 flex-1 overflow-hidden py-1.5 pl-2" />
    </section>
  );
}
