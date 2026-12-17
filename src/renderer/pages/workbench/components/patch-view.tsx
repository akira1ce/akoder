import { code as highlighter } from '@streamdown/code';
import type { BundledLanguage, ThemedToken } from 'shiki';
import { useEffect, useMemo, useState } from 'react';
import { useDarkMode } from '../../../theme.ts';

/** Extensions we can highlight; anything else still gets diff colors. */
const languages: Record<string, BundledLanguage> = {
  c: 'c',
  cc: 'cpp',
  cjs: 'javascript',
  cpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  dart: 'dart',
  go: 'go',
  h: 'c',
  hpp: 'cpp',
  html: 'html',
  java: 'java',
  js: 'javascript',
  json: 'json',
  jsx: 'jsx',
  kt: 'kotlin',
  less: 'less',
  lua: 'lua',
  md: 'markdown',
  mjs: 'javascript',
  php: 'php',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  sass: 'sass',
  scss: 'scss',
  sh: 'bash',
  sql: 'sql',
  svelte: 'svelte',
  swift: 'swift',
  toml: 'toml',
  ts: 'typescript',
  tsx: 'tsx',
  vue: 'vue',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  zsh: 'bash',
};

/** Above this a patch is shown with diff colors only: highlighting it would stall the panel. */
const maxHighlightLines = 1200;

type Row = { key: string; kind: 'add' | 'del' | 'context'; text: string; code: number } | { key: string; kind: 'hunk' };

function parsePatch(patch: string) {
  const rows: Row[] = [];
  const codeLines: string[] = [];
  // The first two lines are the `---`/`+++` file headers.
  for (const [index, line] of patch.split(/\r?\n/).slice(2).entries()) {
    if (line.startsWith('@@')) {
      rows.push({ key: `h${index}`, kind: 'hunk' });
      continue;
    }
    const marker = line[0];
    if (marker !== ' ' && marker !== '+' && marker !== '-') continue;
    rows.push({
      key: `l${index}`,
      kind: marker === '+' ? 'add' : marker === '-' ? 'del' : 'context',
      text: line.slice(1) || ' ',
      code: codeLines.length,
    });
    codeLines.push(line.slice(1));
  }
  return { rows, code: codeLines.join('\n') };
}

function languageOf(path: string | undefined) {
  const extension = path?.split('.').pop()?.toLowerCase();
  return extension ? languages[extension] : undefined;
}

const backgrounds = {
  add: 'bg-positive/10',
  del: 'bg-danger-soft',
  context: '',
} as const;

/** Diff body: line colors from the patch markers, token colors from the file's language. */
export function PatchView({
  patch,
  path,
  enabled = true,
  className,
}: {
  patch: string;
  path?: string;
  /** Skip highlighting while the patch is collapsed. */
  enabled?: boolean;
  className?: string;
}) {
  const parsed = useMemo(() => parsePatch(patch), [patch]);
  const dark = useDarkMode();
  const language = languageOf(path);
  const [tokens, setTokens] = useState<ThemedToken[][] | null>(null);
  const lines = parsed.rows.length;

  useEffect(() => {
    const supported = language !== undefined && highlighter.supportsLanguage(language);
    if (!enabled || !supported || lines > maxHighlightLines) {
      setTokens(null);
      return;
    }
    let active = true;
    const theme = dark ? 'github-dark' : 'github-light';
    const apply = (result: { tokens: ThemedToken[][] } | null) => {
      if (active && result) setTokens(result.tokens);
    };
    apply(highlighter.highlight({ code: parsed.code, language, themes: [theme, theme] }, apply));
    return () => {
      active = false;
    };
  }, [dark, enabled, language, lines, parsed.code]);

  return (
    <pre
      tabIndex={0}
      aria-label="文件差异"
      className={`overflow-auto py-2 font-mono text-xs leading-5 focus-visible:-outline-offset-2 ${className ?? ''}`}
    >
      {parsed.rows.map((row) =>
        row.kind === 'hunk' ? (
          <span key={row.key} aria-hidden="true" className="block h-2" />
        ) : (
          <span key={row.key} className={`block w-max min-w-full px-3 ${backgrounds[row.kind]}`}>
            {tokens?.[row.code]
              ? tokens[row.code].map((token, index) => (
                  <span key={index} style={token.htmlStyle as React.CSSProperties}>
                    {token.content}
                  </span>
                ))
              : row.text}
          </span>
        )
      )}
    </pre>
  );
}
