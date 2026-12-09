import { ArrowLeft, Plus } from "lucide-react"
import { useRef } from "react"
import { useNavigate } from "react-router"
import type { WorkbenchApi } from "../../shared/workbench.ts"
import { ProviderEditor, type ProviderEditorHandle } from "./provider-editor.tsx"
import { ProviderRemoval, type ProviderRemovalHandle } from "./provider-removal.tsx"
import { useSettings } from "./store.ts"

export function SettingsPage({ api }: { api: WorkbenchApi }) {
  const navigate = useNavigate()
  const providers = useSettings((state) => state.providers)
  const addButton = useRef<HTMLButtonElement>(null)
  const editor = useRef<ProviderEditorHandle>(null)
  const removal = useRef<ProviderRemovalHandle>(null)

  return (
    <main className="flex h-dvh min-h-0 flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-3 border-b border-line px-4 sm:px-6">
        <button type="button" onClick={() => { void navigate("/", { replace: true }) }} className="button button-quiet min-h-8 px-2 font-medium">
          <ArrowLeft size={16} />
          返回工作台
        </button>
        <h1 className="text-sm font-semibold">设置</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6">
        <section aria-labelledby="settings-providers" className="mx-auto w-full max-w-3xl py-5 sm:py-7">
          <div className="flex items-center justify-between gap-3">
            <h2 id="settings-providers" className="text-base font-semibold">模型供应商</h2>
            <button
              ref={addButton}
              type="button"
              aria-label="添加供应商"
              aria-haspopup="dialog"
              className="button button-secondary"
              onClick={(event) => editor.current?.open(event.currentTarget)}
            >
              <Plus size={15} /> 添加供应商
            </button>
          </div>
          {providers.length > 0 ? (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
              {providers.map((item) => (
                <li key={item.id} className="flex min-w-0 items-center gap-2 px-3 py-2.5 sm:gap-4 sm:px-4">
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium" title={item.name}>{item.name}</span>
                    <code className="mt-0.5 block truncate text-xs text-muted" title={item.baseUrl}>{item.baseUrl}</code>
                  </div>
                  <button
                    type="button"
                    aria-label={`编辑 ${item.name}`}
                    aria-haspopup="dialog"
                    className="button button-quiet min-h-8 px-2 text-xs"
                    onClick={(event) => editor.current?.open(event.currentTarget, item)}
                  >编辑</button>
                  <button
                    type="button"
                    aria-label={`删除 ${item.name}`}
                    aria-haspopup="dialog"
                    className="button min-h-8 px-2 text-xs text-muted hover:bg-danger-soft hover:text-danger"
                    onClick={(event) => removal.current?.open(event.currentTarget, item)}
                  >删除</button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 py-3 text-sm text-muted">还没有供应商。</p>}
        </section>
      </div>
      <ProviderEditor api={api} ref={editor} />
      <ProviderRemoval api={api} fallback={addButton} ref={removal} />
    </main>
  )
}
