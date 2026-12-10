import { ArrowLeft, Plus } from "lucide-react"
import { useRef } from "react"
import { useNavigate } from "react-router"
import type { WorkbenchApi } from "../../shared/workbench.ts"
import { Button } from "../components/button.tsx"
import { DeleteDialog, type DeleteDialogHandle } from "../components/delete-dialog.tsx"
import { ProviderEditor, type ProviderEditorHandle } from "./provider-editor.tsx"
import { removeProvider, useSettings } from "./store.ts"

export function SettingsPage({ api }: { api: WorkbenchApi }) {
  const navigate = useNavigate()
  const providers = useSettings((state) => state.providers)
  const addButton = useRef<HTMLButtonElement>(null)
  const editor = useRef<ProviderEditorHandle>(null)
  const removal = useRef<DeleteDialogHandle>(null)

  return (
    <main className="flex h-dvh min-h-0 flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-3 border-b border-line px-4 sm:px-6">
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={() => { void navigate("/", { replace: true }) }} className="font-medium">
          返回工作台
        </Button>
        <h1 className="text-sm font-semibold">设置</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6">
        <section aria-labelledby="settings-providers" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
          <div className="flex items-center justify-between gap-3">
            <h2 id="settings-providers" className="text-base font-semibold">模型供应商</h2>
            <Button
              ref={addButton}
              variant="outline"
              icon={<Plus />}
              aria-label="添加供应商"
              aria-haspopup="dialog"
              onClick={(event) => editor.current?.open(event.currentTarget)}
            >
              添加供应商
            </Button>
          </div>
          {providers.length > 0 ? (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {providers.map((item) => (
                <li key={item.id} className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium" title={item.name}>{item.name}</span>
                    <code className="mt-0.5 block truncate text-xs text-muted" title={item.baseUrl}>{item.baseUrl}</code>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`编辑 ${item.name}`}
                    aria-haspopup="dialog"
                    className="text-xs"
                    onClick={(event) => editor.current?.open(event.currentTarget, item)}
                  >编辑</Button>
                  <Button
                    variant="ghost"
                    type="error"
                    size="sm"
                    aria-label={`删除 ${item.name}`}
                    aria-haspopup="dialog"
                    className="text-xs text-muted not-disabled:hover:bg-danger-soft not-disabled:hover:text-danger"
                    onClick={(event) => removal.current?.open(
                      event.currentTarget,
                      item.id,
                      `将移除“${item.name}”的供应商配置。使用该供应商的会话会保留历史，下次发送前需重新选择模型。`,
                    )}
                  >删除</Button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 py-3 text-sm text-muted">还没有供应商。</p>}
        </section>
      </div>
      <ProviderEditor api={api} ref={editor} />
      <DeleteDialog label="删除供应商" fallback={addButton} ref={removal} onDelete={async (id) => {
        await api.deleteProvider(id)
        removeProvider(id)
      }} />
    </main>
  )
}
