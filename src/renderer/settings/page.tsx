import { ArrowLeft, Plus } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router"
import type { SaveProviderInput } from "../../shared/providers.ts"
import type { WorkbenchApi } from "../../shared/workbench.ts"
import { errorText } from "../error-text.ts"
import { ProviderEditor, type ProviderSaveState } from "./provider-editor.tsx"
import { upsertProvider, useSettings } from "./store.ts"

export function SettingsPage({ api }: { api: WorkbenchApi }) {
  const navigate = useNavigate()
  const providers = useSettings((state) => state.providers)
  const [selectedId, setSelectedId] = useState(() => providers.at(0)?.id ?? null)
  const [saveState, setSaveState] = useState<ProviderSaveState>({ kind: "idle" })
  const provider = providers.find((item) => item.id === selectedId)
  const saving = saveState.kind === "saving"

  function selectProvider(id: string | null) {
    if (id === selectedId || saving) return
    setSelectedId(id)
    setSaveState({ kind: "idle" })
  }

  async function saveProvider(input: SaveProviderInput) {
    if (saving) return null
    setSaveState({ kind: "saving" })
    try {
      const saved = await api.saveProvider(input)
      upsertProvider(saved)
      setSelectedId(saved.id)
      setSaveState({ kind: "saved" })
      return saved
    } catch (cause) {
      setSaveState({ kind: "error", message: errorText(cause, "无法保存供应商。") })
      return null
    }
  }

  return (
    <main className="flex h-dvh min-h-0 flex-col">
      <header className="flex min-h-14 shrink-0 items-center gap-3 border-b border-line px-4 sm:px-6">
        <button type="button" onClick={() => { void navigate("/", { replace: true }) }} disabled={saving} className="button button-quiet min-h-8 px-2 font-medium">
          <ArrowLeft size={16} />
          返回工作台
        </button>
        <h1 className="text-sm font-semibold">设置</h1>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-6">
        <div className="mx-auto grid w-full max-w-4xl items-start gap-4 py-5 sm:py-7 md:grid-cols-[200px_minmax(0,1fr)] md:gap-6">
          <section aria-labelledby="settings-providers" className="min-w-0">
            <div className="flex min-h-9 items-center justify-between gap-2 md:px-2">
              <h2 id="settings-providers" className="text-sm font-semibold">模型供应商</h2>
              <button type="button" aria-label="添加供应商" aria-pressed={selectedId === null} className="button button-quiet min-h-8 gap-1 px-2 text-xs" disabled={saving} onClick={() => selectProvider(null)}>
                <Plus size={14} /> 添加
              </button>
            </div>
            {providers.length > 0 && (
              <ul className="mt-2 flex gap-1 overflow-x-auto p-0.5 md:flex-col">
                {providers.map((item) => (
                  <li key={item.id} className="min-w-0 shrink-0 md:shrink">
                    <button type="button" aria-pressed={item.id === selectedId} disabled={saving} onClick={() => selectProvider(item.id)} className="block w-full max-w-48 min-w-0 rounded-lg px-3 py-2 text-left enabled:hover:bg-surface focus-visible:-outline-offset-2 aria-pressed:bg-surface md:max-w-none">
                      <span className="block truncate text-sm font-medium" title={item.name}>{item.name}</span>
                      <code className="mt-0.5 block truncate text-[11px] text-muted" title={item.baseUrl}>{item.baseUrl}</code>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <ProviderEditor
            key={selectedId ?? "new"}
            provider={provider}
            saveState={saveState}
            onEdit={() => { if (saveState.kind === "saved" || saveState.kind === "error") setSaveState({ kind: "idle" }) }}
            onSave={saveProvider}
          />
        </div>
      </div>
    </main>
  )
}
