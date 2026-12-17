import * as AlertDialog from "@animate-ui/react/primitives/radix-ui/alert-dialog"
import { useImperativeHandle, useState, type Ref } from "react"
import { errorText } from "@render/error-text.ts"
import { Button } from "./button.tsx"

interface DeleteDialogContext {
  id: string
  description: string
}

export interface DeleteDialogHandle {
  handleOpen(context: DeleteDialogContext): void
}

type RemovalState = { kind: "idle" | "deleting" } | { kind: "error"; message: string }

interface DeleteDialogProps {
  label: string
  onDelete(id: string): Promise<void>
  ref: Ref<DeleteDialogHandle>
}

export function DeleteDialog({ label, onDelete, ref }: DeleteDialogProps) {
  const [target, setTarget] = useState<DeleteDialogContext | null>(null)
  const [state, setState] = useState<RemovalState>({ kind: "idle" })
  const deleting = state.kind === "deleting"

  useImperativeHandle(ref, () => ({
    handleOpen(context) {
      setTarget(context)
      setState({ kind: "idle" })
    },
  }), [])

  function close() {
    setTarget(null)
    setState({ kind: "idle" })
  }

  async function confirm() {
    if (!target || deleting) return

    setState({ kind: "deleting" })
    try {
      await onDelete(target.id)
      close()
    } catch (cause) {
      setState({ kind: "error", message: errorText(cause, `无法${label}。`) })
    }
  }

  return (
    <AlertDialog.Root open={target !== null} onOpenChange={(next) => { if (!next && !deleting) close() }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-20 bg-overlay" />
        <AlertDialog.Content
          aria-modal="true"
          className="fixed inset-0 z-30 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[420px] overflow-y-auto rounded-xl border border-line bg-canvas p-5 shadow-xl sm:p-6"
        >
          <AlertDialog.Title className="text-base font-semibold">{label}？</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm leading-6 text-muted wrap-anywhere">
            {target?.description}
          </AlertDialog.Description>
          {state.kind === "error" && <p role="alert" className="mt-3 text-sm text-danger wrap-anywhere">{state.message}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button asChild variant="outline">
              <AlertDialog.Cancel disabled={deleting}>取消</AlertDialog.Cancel>
            </Button>
            <Button asChild type="error">
              <AlertDialog.Action disabled={deleting} onClick={(event) => { event.preventDefault(); void confirm() }}>
                {deleting ? "删除中…" : label}
              </AlertDialog.Action>
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
