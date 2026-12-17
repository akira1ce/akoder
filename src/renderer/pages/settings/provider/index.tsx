import { ExternalLink, Plus } from 'lucide-react';
import { useRef } from 'react';
import type { WorkbenchApi } from '../../../../shared/workbench.ts';
import { Button } from '../../../components/button.tsx';
import { DeleteDialog, type DeleteDialogHandle } from '../../../components/delete-dialog.tsx';
import { ProviderEditor, type ProviderEditorHandle } from './editor.tsx';
import { removeProvider, useSettings } from '../store.ts';

export function ProviderSettingsPage({ api }: { api: WorkbenchApi }) {
  const providers = useSettings((state) => state.providers);
  const editorRef = useRef<ProviderEditorHandle>(null);
  const deleteDialogRef = useRef<DeleteDialogHandle>(null);

  return (
    <section aria-labelledby="settings-providers" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
      <div className="flex items-center justify-between gap-3">
        <h2 id="settings-providers" className="text-lg font-semibold tracking-tight">
          模型供应商
        </h2>
        <Button
          variant="outline"
          icon={<Plus />}
          aria-label="添加供应商"
          aria-haspopup="dialog"
          onClick={() => editorRef.current?.handleOpen({})}
        >
          添加供应商
        </Button>
      </div>
      {providers.length > 0 ? (
        <ul className="divide-line border-line mt-3 divide-y rounded-xl border">
          {providers.map((item) => (
            <li key={item.id} className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4">
              <div className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium" title={item.name}>
                    {item.name}
                  </span>
                  {item.website && (
                    <a
                      href={item.website}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`打开 ${item.name} 官网`}
                      title={item.website}
                      className="text-muted hover:text-ink inline-flex shrink-0 items-center gap-0.5 rounded text-xs focus-visible:-outline-offset-2"
                    >
                      <ExternalLink size={12} aria-hidden="true" />
                      官网
                    </a>
                  )}
                </span>
                <code className="text-muted mt-0.5 block truncate text-xs" title={item.baseUrl}>
                  {item.baseUrl}
                </code>
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`编辑 ${item.name}`}
                aria-haspopup="dialog"
                className="text-xs"
                onClick={() => editorRef.current?.handleOpen({ provider: item })}
              >
                编辑
              </Button>
              <Button
                variant="ghost"
                type="error"
                size="sm"
                aria-label={`删除 ${item.name}`}
                aria-haspopup="dialog"
                className="text-muted not-disabled:hover:bg-danger-soft not-disabled:hover:text-danger text-xs"
                onClick={() =>
                  deleteDialogRef.current?.handleOpen({
                    id: item.id,
                    description: `将移除“${item.name}”的供应商配置。使用该供应商的会话会保留历史，下次发送前需重新选择模型。`,
                  })
                }
              >
                删除
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted mt-3 py-3 text-sm">还没有供应商。</p>
      )}
      <ProviderEditor api={api} ref={editorRef} />
      <DeleteDialog
        label="删除供应商"
        ref={deleteDialogRef}
        onDelete={async (id) => {
          await api.deleteProvider(id);
          removeProvider(id);
        }}
      />
    </section>
  );
}
