import * as AlertDialog from "@animate-ui/react/primitives/radix-ui/alert-dialog"
import { useImperativeHandle, useRef, useState, type Ref, type RefObject } from "react"
import type { ProviderView } from "../../shared/providers.ts"
import type { WorkbenchApi } from "../../shared/workbench.ts"
import { Button } from "../components/button.tsx"
import { errorText } from "../error-text.ts"
import { removeProvider } from "./store.ts"

export interface ProviderRemovalHandle {
  open(trigger: HTMLButtonElement, provider: ProviderView): void
}

type RemovalState = { kind: "idle" | "deleting" } | { kind: "error"; message: string }

interface ProviderRemovalProps {
  api: WorkbenchApi
  fallback: RefObject<HTMLButtonElement | null>
  ref: Ref<ProviderRemovalHandle>
}

export function ProviderRemoval({ api, fallback, ref }: ProviderRemovalProps) {
  const origin = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const [provider, setProvider] = useState<ProviderView | null>(null)
  const [state, setState] = useState<RemovalState>({ kind: "idle" })
  const deleting = state.kind === "deleting"

  useImperativeHandle(ref, () => ({
    open(trigger, record) {
      origin.current = trigger
      setProvider(record)
      setState({ kind: "idle" })
    },
  }), [])

  function close() {
    setProvider(null)
    setState({ kind: "idle" })
  }

  async function confirm() {
    if (!provider || deleting) return

    setState({ kind: "deleting" })
    try {
      await api.deleteProvider(provider.id)
      removeProvider(provider.id)
      close()
    } catch (cause) {
      setState({ kind: "error", message: errorText(cause, "无法删除供应商。") })
    }
  }

  return (
    <AlertDialog.Root open={provider !== null} onOpenChange={(next) => { if (!next && !deleting) close() }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-20 bg-ink/30" />
        <AlertDialog.Content
          aria-modal="true"
          className="fixed inset-0 z-30 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[420px] overflow-y-auto rounded-xl border border-line bg-canvas p-5 shadow-xl sm:p-6"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            if (cancel.current?.isConnected) return
            const target = origin.current?.isConnected ? origin.current : fallback.current
            target?.focus()
            origin.current = null
          }}
        >
          <AlertDialog.Title className="text-base font-semibold">删除供应商？</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm leading-6 text-muted wrap-anywhere">
            将移除“{provider?.name}”的供应商配置。使用该供应商的会话会保留历史，下次发送前需重新选择模型。
          </AlertDialog.Description>
          {state.kind === "error" && <p role="alert" className="mt-3 text-sm text-danger wrap-anywhere">{state.message}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button asChild variant="outline">
              <AlertDialog.Cancel ref={cancel} disabled={deleting}>取消</AlertDialog.Cancel>
            </Button>
            <Button asChild type="error">
              <AlertDialog.Action disabled={deleting} onClick={(event) => { event.preventDefault(); void confirm() }}>
                {deleting ? "删除中…" : "删除供应商"}
              </AlertDialog.Action>
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
