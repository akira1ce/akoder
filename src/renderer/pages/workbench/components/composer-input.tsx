import { File } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { maxClipboardFileBytes, type WorkbenchApi } from '@/shared/workbench.ts';
import { errorText } from '@render/error-text.ts';
import {
  composerSelection,
  fileMentionAtCaret,
  insertComposerParts,
  readComposerParts,
  writeComposerParts,
} from '../utils/composer-content.ts';
import { useWorkbench, workbenchActions } from '../store.ts';
import type { ComposerPart, Draft } from '../types.ts';

interface ComposerInputProps {
  api: WorkbenchApi;
  taskId: string | null;
  draft: Draft;
  disabled: boolean;
  canSend: boolean;
  /** With an empty input, Cmd/Ctrl+Enter inserts the last queued instruction. */
  onSteerQueued?: () => void;
}

export function ComposerInput({ api, taskId, draft, disabled, canSend, onSteerQueued }: ComposerInputProps) {
  const editor = useRef<HTMLDivElement>(null);
  const rendered = useRef<ComposerPart[]>(null);
  const composing = useRef(false);
  const listId = useId();
  const [mention, setMention] = useState<{ query: string; index: number } | null>(null);
  const [search, setSearch] = useState<{ query: string; paths: string[]; error?: string } | null>(null);
  const readOnly = draft.pending === 'send' || draft.pending === 'paste';
  const query = disabled || readOnly ? undefined : mention?.query;
  const result = query !== undefined && query === search?.query ? search : null;
  const paths = result?.paths ?? [];
  const index = Math.min(mention?.index ?? 0, paths.length - 1);
  const activeOption = index >= 0 ? listId + '-' + index : undefined;
  const placeholder = disabled
    ? '打开或新建会话后即可输入指令'
    : draft.pending === 'paste'
      ? '正在粘贴文件…'
      : '描述你想完成的工作，输入 @ 引用文件…';

  useLayoutEffect(() => {
    if (editor.current && rendered.current !== draft.parts) {
      writeComposerParts(editor.current, draft.parts);
      rendered.current = draft.parts;
    }
  }, [draft.parts]);

  useEffect(() => {
    if (!taskId || query === undefined) return;
    let current = true;
    const timer = window.setTimeout(
      () => {
        void api.searchTaskFiles(taskId, query).then(
          (paths) => {
            if (current) setSearch({ query, paths });
          },
          (error) => {
            if (current) setSearch({ query, paths: [], error: errorText(error, '无法搜索文件。') });
          }
        );
      },
      query ? 60 : 0
    );
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [api, taskId, query]);

  useEffect(() => {
    if (activeOption) document.getElementById(activeOption)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeOption]);

  function syncMention(node: HTMLDivElement) {
    if (composing.current || readOnly) return;
    const next = fileMentionAtCaret(node);
    setMention((previous) => (next ? (previous?.query === next.query ? previous : { query: next.query, index: 0 }) : null));
  }

  function syncDraft(node: HTMLDivElement) {
    if (!taskId) return;
    const parts = readComposerParts(node);
    rendered.current = parts;
    workbenchActions.updateDraft(taskId, { parts, error: null });
  }

  function choose(path: string) {
    const node = editor.current;
    if (!node) return;
    const token = fileMentionAtCaret(node);
    if (!token || token.query !== query) return;
    insertComposerParts(node, token.range, [{ path, name: path.split('/').at(-1) ?? path }, ' ']);
    syncDraft(node);
    setMention(null);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || composing.current || event.keyCode === 229) return;
    if (query !== undefined && mention) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMention(null);
        return;
      }
      if (paths.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setMention({ ...mention, index: (index + step + paths.length) % paths.length });
        return;
      }
      if (!event.shiftKey && (event.key === 'Enter' || event.key === 'Tab') && paths.length) {
        event.preventDefault();
        choose(paths[index]);
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey && !result) {
        event.preventDefault();
        return;
      }
    }
    if (event.key !== 'Enter' || event.shiftKey) return;
    if ((event.metaKey || event.ctrlKey) && !canSend && onSteerQueued) {
      event.preventDefault();
      onSteerQueued();
      return;
    }
    if (!canSend) return;
    event.preventDefault();
    event.currentTarget.closest('form')?.requestSubmit();
  }

  async function paste(event: ClipboardEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!taskId || disabled || readOnly) return;
    const node = event.currentTarget;
    const range = composerSelection(node) ?? node.ownerDocument.createRange();
    if (!node.contains(range.commonAncestorContainer)) {
      range.selectNodeContents(node);
      range.collapse(false);
    }
    const files = Array.from(event.clipboardData.files);
    if (!files.length) {
      const text = event.clipboardData.getData('text/plain');
      if (text) {
        insertComposerParts(node, range, [text]);
        syncDraft(node);
        syncMention(node);
      }
      return;
    }
    if (useWorkbench.getState().drafts[taskId]?.pending) return;
    if (files.some((file) => file.size > maxClipboardFileBytes)) {
      workbenchActions.updateDraft(taskId, { error: '剪贴板文件不能超过 20 MB。' });
      return;
    }

    // A live range moves outside the editor when switching sessions unmounts it.
    const { startContainer, startOffset, endContainer, endOffset } = range;
    const parts: ComposerPart[] = [];
    let error: string | null = null;
    setMention(null);
    workbenchActions.updateDraft(taskId, { pending: 'paste', error: null });
    try {
      for (const file of files) {
        const path = await api.saveTaskAttachment(taskId, file.name, await file.arrayBuffer());
        parts.push({ path, name: file.name }, ' ');
      }
    } catch (cause) {
      error = errorText(cause, '无法粘贴文件。');
    } finally {
      if (parts.length) {
        const insertion = node.ownerDocument.createRange();
        insertion.setStart(startContainer, startOffset);
        insertion.setEnd(endContainer, endOffset);
        insertComposerParts(node, insertion, parts);
        syncDraft(node);
      }
      workbenchActions.updateDraft(taskId, { pending: null, error });
    }
  }

  return (
    <div className="relative">
      {query !== undefined && (
        <div className="border-line bg-canvas absolute inset-x-0 bottom-full z-20 mb-2 max-w-lg rounded-xl border p-1 shadow-lg">
          {paths.length ? (
            <ul id={listId} role="listbox" aria-label="工作区文件" className="max-h-56 overflow-y-auto overscroll-contain">
              {paths.map((path, itemIndex) => {
                const slash = path.lastIndexOf('/');
                return (
                  <li
                    key={path}
                    id={listId + '-' + itemIndex}
                    role="option"
                    aria-selected={itemIndex === index}
                    title={path}
                    className="hover:bg-surface aria-selected:bg-accent-soft flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(path)}
                  >
                    <File size={15} className="text-muted shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{path.slice(slash + 1)}</span>
                      {slash >= 0 && <span className="text-muted block truncate text-xs">{path.slice(0, slash)}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p role="status" className="text-muted px-2.5 py-1.5 text-sm">
              {result?.error ?? (result ? '未找到匹配文件' : '正在搜索文件…')}
            </p>
          )}
        </div>
      )}
      {!draft.parts.length && (
        <span aria-hidden="true" className="text-muted pointer-events-none absolute inset-x-4 top-3 text-sm leading-6">
          {placeholder}
        </span>
      )}
      <div
        ref={editor}
        role="textbox"
        aria-label="输入任务指令"
        aria-placeholder={placeholder}
        aria-multiline="true"
        aria-autocomplete="list"
        aria-controls={paths.length ? listId : undefined}
        aria-activedescendant={activeOption}
        aria-disabled={disabled}
        aria-readonly={readOnly}
        aria-busy={draft.pending === 'paste'}
        tabIndex={disabled ? -1 : 0}
        contentEditable={!disabled && !readOnly}
        className="block max-h-40 min-h-15 w-full overflow-y-auto overscroll-contain rounded-t-2xl px-4 pt-3 text-sm leading-6 wrap-anywhere whitespace-pre-wrap outline-none"
        onInput={(event) => {
          syncDraft(event.currentTarget);
          syncMention(event.currentTarget);
        }}
        onSelect={(event) => syncMention(event.currentTarget)}
        onClick={(event) => syncMention(event.currentTarget)}
        onBlur={() => setMention(null)}
        onCompositionStart={() => {
          composing.current = true;
          setMention(null);
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          syncDraft(event.currentTarget);
          syncMention(event.currentTarget);
        }}
        onKeyDown={keyDown}
        onPaste={(event) => {
          void paste(event);
        }}
        onDrop={(event) => event.preventDefault()}
      />
    </div>
  );
}
