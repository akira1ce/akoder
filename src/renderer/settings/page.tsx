import { ArrowLeft } from "lucide-react"
import { useState, type SubmitEvent } from "react"
import { useNavigate } from "react-router"
import type { WorkbenchApi } from "../../shared/workbench.ts"
import { errorText } from "../error-text.ts"
import { setModel, useSettings } from "./store.ts"

export function SettingsPage({ api }: { api: WorkbenchApi }) {
  const navigate = useNavigate()
  const model = useSettings((state) => state.model)
  const [key, setKey] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = key.trim()
    if (saving || !value) return

    setSaving(true)
    setError(null)
    try {
      setModel(await api.saveApiKey(value))
      void navigate("/", { replace: true })
    } catch (cause) {
      setError(errorText(cause, "无法保存 API Key。"))
    } finally {
      setSaving(false)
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
        <section aria-labelledby="deepseek-settings" className="mx-auto w-full max-w-xl py-7 sm:py-10">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="deepseek-settings" className="text-lg font-semibold tracking-tight">DeepSeek</h2>
              {model && <p className="mt-1 font-mono text-xs text-muted">{model.modelId}</p>}
            </div>
            <span className={`pt-1 text-xs ${model?.configured ? "text-positive" : "text-muted"}`}>
              {model?.configured ? "已配置" : "未配置"}
            </span>
          </div>
          <form className="mt-5 space-y-4 rounded-xl border border-line p-4 sm:p-5" onSubmit={save}>
            <label className="block text-sm font-medium" htmlFor="deepseek-key">API Key</label>
            <input
              id="deepseek-key"
              type="password"
              aria-describedby="deepseek-key-help"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              className="-mt-2 block w-full rounded-lg border border-line px-3 py-2.5 font-mono text-sm placeholder:text-muted"
              placeholder={model?.configured ? "输入新的 API Key" : "sk-…"}
              value={key}
              onChange={(event) => setKey(event.target.value)}
              readOnly={saving}
              required
            />
            <p id="deepseek-key-help" className="text-sm leading-6 text-muted">
              {model?.configured ? "保存后将替换现有密钥。" : "保存 API Key 后即可向 DeepSeek 发送任务。"}
            </p>
            {error && <p role="alert" className="text-sm leading-6 text-danger wrap-anywhere">{error}</p>}
            <button type="submit" className="button button-primary" disabled={saving || !key.trim()}>
              {saving ? "保存中…" : "保存 API Key"}
            </button>
          </form>
        </section>
      </div>
    </main>
  )
}
