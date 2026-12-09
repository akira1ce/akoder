import * as Select from "@animate-ui/react/primitives/radix-ui/select"
import { Check, ChevronDown, Plus, X } from "lucide-react"
import { useRef, useState, type SubmitEvent } from "react"
import { providerApis, type ProviderApi, type ProviderView, type SaveProviderInput } from "../../shared/providers.ts"

export type ProviderSaveState = { kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string }

const apiLabels = {
  "openai-completions": "OpenAI Chat Completions",
  "openai-responses": "OpenAI Responses",
  "anthropic-messages": "Anthropic Messages",
} satisfies Record<ProviderApi, string>

const fieldClassName = "min-h-9 w-full min-w-0 rounded-lg border border-line bg-canvas px-3 py-2 text-sm placeholder:text-muted"
const modelColumns = "grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] items-center gap-2"

function providerDraft(provider?: ProviderView) {
  return {
    name: provider?.name ?? "",
    baseUrl: provider?.baseUrl ?? "",
    api: provider?.api ?? providerApis[0],
    apiKey: "",
    models: provider?.models.map((item, rowId) => ({
      rowId,
      id: item.id,
      name: item.name === item.id ? "" : item.name,
    })) ?? [{ rowId: 0, id: "", name: "" }],
  }
}

interface ProviderEditorProps {
  provider?: ProviderView
  saveState: ProviderSaveState
  onEdit(): void
  onSave(input: SaveProviderInput): Promise<ProviderView | null>
}

export function ProviderEditor({ provider, saveState, onEdit, onSave }: ProviderEditorProps) {
  const [draft, setDraft] = useState(() => providerDraft(provider))
  const nextRowId = useRef(draft.models.length)
  const saving = saveState.kind === "saving"
  const keepsKey = provider?.configured && URL.parse(provider.baseUrl)?.origin === URL.parse(draft.baseUrl.trim())?.origin

  function updateDraft(updates: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...updates }))
    onEdit()
  }

  function updateModel(rowId: number, field: "id" | "name", value: string) {
    updateDraft({ models: draft.models.map((item) => item.rowId === rowId ? { ...item, [field]: value } : item) })
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return

    const apiKey = draft.apiKey.trim()
    const result = await onSave({
      id: provider?.id,
      name: draft.name.trim(),
      baseUrl: draft.baseUrl.trim(),
      api: draft.api,
      ...(apiKey && { apiKey }),
      models: draft.models.map((item) => ({ id: item.id.trim(), name: item.name.trim() || item.id.trim() })),
    })
    if (result) {
      const saved = providerDraft(result)
      nextRowId.current = saved.models.length
      setDraft(saved)
    }
  }

  return (
    <section aria-labelledby="provider-editor-title" className="min-w-0 rounded-xl border border-line p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="provider-editor-title" className="min-w-0 truncate text-base font-semibold" title={provider?.name}>
          {provider?.name ?? "添加供应商"}
        </h2>
        {provider && <span className={`shrink-0 text-xs ${provider.configured ? "text-positive" : "text-muted"}`}>
          {provider.configured ? "密钥已配置" : "未配置密钥"}
        </span>}
      </div>
      <form className="mt-5" onSubmit={save}>
        <fieldset disabled={saving} className="min-w-0 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              供应商名称
              <input className={fieldClassName} value={draft.name} onChange={(event) => updateDraft({ name: event.target.value })} required />
            </label>
            <div className="grid min-w-0 gap-1.5">
              <label htmlFor="provider-api" className="text-sm font-medium">API 格式</label>
              <Select.Root value={draft.api} disabled={saving} onValueChange={(value) => {
                const api = providerApis.find((item) => item === value)
                if (api) updateDraft({ api })
              }}>
                <Select.Trigger id="provider-api" className={`${fieldClassName} flex items-center justify-between gap-2 text-left enabled:hover:bg-surface`}>
                  <span className="truncate"><Select.Value>{apiLabels[draft.api]}</Select.Value></span>
                  <Select.Icon asChild><ChevronDown size={15} className="shrink-0 text-muted" /></Select.Icon>
                </Select.Trigger>
                <Select.Portal>
                  <Select.Content position="popper" align="start" sideOffset={4} className="z-20 min-w-(--radix-select-trigger-width) rounded-lg border border-line bg-canvas p-1 shadow-lg">
                    <Select.Viewport>
                      {providerApis.map((item) => (
                        <Select.Item key={item} value={item} className="flex cursor-default items-center justify-between gap-3 rounded-md px-2.5 py-2 text-sm outline-none data-highlighted:bg-surface">
                          <Select.ItemText>{apiLabels[item]}</Select.ItemText>
                          <Select.ItemIndicator><Check size={14} /></Select.ItemIndicator>
                        </Select.Item>
                      ))}
                    </Select.Viewport>
                  </Select.Content>
                </Select.Portal>
              </Select.Root>
            </div>
          </div>
          <label className="grid gap-1.5 text-sm font-medium">
            Base URL
            <input
              type="url"
              spellCheck={false}
              className={`${fieldClassName} font-mono`}
              placeholder="https://api.example.com/v1"
              value={draft.baseUrl}
              onChange={(event) => updateDraft({ baseUrl: event.target.value })}
              required
            />
          </label>
          <div className="grid gap-1.5">
            <label htmlFor="provider-api-key" className="text-sm font-medium">API Key</label>
            <input
              id="provider-api-key"
              type="password"
              aria-describedby={provider?.configured ? "provider-key-hint" : undefined}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              className={`${fieldClassName} font-mono`}
              value={draft.apiKey}
              onChange={(event) => updateDraft({ apiKey: event.target.value })}
              required={!keepsKey}
            />
            {provider?.configured && <p id="provider-key-hint" className="text-xs leading-5 text-muted">
              {keepsKey ? "留空保留已保存的密钥。" : "更改服务器地址后，请重新输入 API Key。"}
            </p>}
          </div>
          <div className="space-y-2 border-t border-line pt-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">模型</h3>
              <button type="button" className="button button-quiet min-h-8 px-2 text-xs" onClick={() => {
                const rowId = nextRowId.current++
                updateDraft({ models: [...draft.models, { rowId, id: "", name: "" }] })
              }}>
                <Plus size={14} /> 添加模型
              </button>
            </div>
            <div aria-hidden="true" className={`${modelColumns} text-xs text-muted`}>
              <span>模型 ID</span>
              <span>显示名称（可选）</span>
            </div>
            <ul className="space-y-2">
              {draft.models.map((item, index) => (
                <li key={item.rowId} className={modelColumns}>
                  <input
                    aria-label={`模型 ${index + 1} ID`}
                    className={`${fieldClassName} font-mono`}
                    spellCheck={false}
                    value={item.id}
                    onChange={(event) => updateModel(item.rowId, "id", event.target.value)}
                    required
                  />
                  <input
                    aria-label={`模型 ${index + 1} 显示名称（可选）`}
                    className={fieldClassName}
                    placeholder="默认使用模型 ID"
                    value={item.name}
                    onChange={(event) => updateModel(item.rowId, "name", event.target.value)}
                  />
                  <button
                    type="button"
                    className="button button-quiet size-8 min-h-0 p-0 text-muted"
                    aria-label={`移除模型 ${index + 1}`}
                    title="移除模型"
                    disabled={draft.models.length === 1}
                    onClick={() => updateDraft({ models: draft.models.filter((model) => model.rowId !== item.rowId) })}
                  >
                    <X size={15} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </fieldset>
        {saveState.kind === "error" && <p role="alert" className="mt-4 text-sm text-danger wrap-anywhere">{saveState.message}</p>}
        <div className="mt-5 flex items-center justify-end gap-3 border-t border-line pt-4">
          <span role="status" className="text-xs text-positive">{saveState.kind === "saved" ? "已保存" : ""}</span>
          <button type="submit" className="button button-primary" disabled={saving}>{saving ? "保存中…" : "保存供应商"}</button>
        </div>
      </form>
    </section>
  )
}
