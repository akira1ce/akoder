import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog"
import { X } from "lucide-react"
import { useImperativeHandle, useRef, useState, type Ref, type SubmitEvent } from "react"
import type { ModelStatus, WorkbenchApi } from "../shared/workbench.ts"
import { errorText } from "./error-text.ts"
import { workbenchActions } from "./workbench-store.ts"

export interface KeySettingsHandle {
  open(trigger: HTMLButtonElement, fallback?: HTMLElement | null): void
}

interface KeySettingsProps {
  api: WorkbenchApi
  model: ModelStatus | null
  ref: Ref<KeySettingsHandle>
}

export function KeySettings({ api, model, ref }: KeySettingsProps) {
  const input = useRef<HTMLInputElement>(null)
  const returnFocus = useRef<{ trigger: HTMLButtonElement; fallback?: HTMLElement | null }>(null)
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useImperativeHandle(ref, () => ({
    open(trigger, fallback) {
      returnFocus.current = { trigger, fallback }
      setKey("")
      setError(null)
      setOpen(true)
    },
  }), [])

  function close() {
    setOpen(false)
    setKey("")
    setError(null)
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || !key.trim()) return

    setSaving(true)
    setError(null)
    try {
      workbenchActions.setModel(await api.saveApiKey(key.trim()))
      close()
    } catch (cause) {
      setError(errorText(cause, "无法保存 API Key。"))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next && !saving) close() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-20 bg-ink/30" />
        <Dialog.Content
          aria-modal="true"
          className="fixed inset-0 z-30 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[420px] overflow-y-auto rounded-xl border border-line bg-canvas p-5 shadow-xl sm:p-6"
          onPointerDownOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            input.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (input.current?.isConnected) return
            const origin = returnFocus.current
            returnFocus.current = null
            if (origin?.trigger.isConnected && !origin.trigger.disabled) origin.trigger.focus()
            else origin?.fallback?.focus()
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-base font-semibold">DeepSeek 设置</Dialog.Title>
              {model && <p className="mt-0.5 font-mono text-xs text-muted">{model.modelId}</p>}
            </div>
            <Dialog.Close className="button -mt-1 -mr-2 px-2 text-muted enabled:hover:bg-surface" aria-label="关闭设置" disabled={saving}>
              <X size={17} />
            </Dialog.Close>
          </div>
          <form className="mt-5 space-y-4" onSubmit={save}>
            <label className="block text-sm font-medium" htmlFor="deepseek-key">API Key</label>
            <input
              ref={input}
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
            <Dialog.Description className="text-sm leading-6 text-muted">
              <span id="deepseek-key-help">{model?.configured ? "已配置 API Key。保存后将替换现有密钥。" : "保存 API Key 后即可向 DeepSeek 发送任务。"}</span>
            </Dialog.Description>
            {error && <p role="alert" className="text-sm leading-6 text-danger wrap-anywhere">{error}</p>}
            <div className="flex justify-end gap-2">
              <Dialog.Close className="button button-secondary" disabled={saving}>取消</Dialog.Close>
              <button type="submit" className="button button-primary" disabled={saving || !key.trim()}>{saving ? "保存中…" : "保存 API Key"}</button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
