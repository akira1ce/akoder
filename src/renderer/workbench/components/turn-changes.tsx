import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog"
import { FileDiff, X } from "lucide-react"
import { useEffect, useImperativeHandle, useState, type Ref } from "react"
import type { Activity, ChangedFile, WorkbenchApi } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"
import { errorText } from "../../error-text.ts"

type TurnChanges = Extract<Activity, { role: "changes" }>
type Selection = { changes: TurnChanges; file: ChangedFile }
type Patch = { selection: Selection } & ({ text: string } | { error: string })

const changeLabel = {
  added: "新增",
  modified: "修改",
  deleted: "删除",
  renamed: "重命名",
} satisfies Record<ChangedFile["kind"], string>

function LineCounts({ additions, deletions }: Pick<ChangedFile, "additions" | "deletions">) {
  return (
    <span className="flex shrink-0 items-center gap-2 font-mono text-xs">
      <span className="text-positive">+{additions}</span>
      <span className="text-danger">−{deletions}</span>
    </span>
  )
}

export function TurnChangesRow({ changes, onOpen }: { changes: TurnChanges; onOpen(): void }) {
  const count = new Set(changes.files.map((file) => file.path)).size
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-1.5 text-sm">
      <FileDiff size={16} className="shrink-0 text-muted" aria-hidden="true" />
      <span className="font-medium">本轮变更 · {count} 个文件</span>
      <LineCounts
        additions={changes.files.reduce((sum, file) => sum + file.additions, 0)}
        deletions={changes.files.reduce((sum, file) => sum + file.deletions, 0)}
      />
      <Button variant="ghost" size="sm" className="ml-auto text-xs" onClick={onOpen}>查看变更</Button>
    </li>
  )
}

export interface ChangeDiffHandle {
  handleOpen(context: TurnChanges): void
}

export function ChangeDiffPanel({ api, taskId, ref }: { api: WorkbenchApi; taskId: string; ref: Ref<ChangeDiffHandle> }) {
  const [selection, setSelection] = useState<Selection | null>(null)
  const [loaded, setLoaded] = useState<Patch | null>(null)
  const patch = loaded?.selection === selection ? loaded : null

  useImperativeHandle(ref, () => ({
    handleOpen(changes) {
      const file = changes.files[0]
      if (file) setSelection({ changes, file })
    },
  }), [])

  useEffect(() => {
    if (!selection) return
    let current = true
    async function load(selected: Selection) {
      try {
        const text = await api.getChangeDiff(taskId, selected.changes.id, selected.file.id)
        if (current) setLoaded({ selection: selected, text })
      } catch (cause) {
        if (current) setLoaded({ selection: selected, error: errorText(cause, "无法读取变更。") })
      }
    }
    void load(selection)
    return () => { current = false }
  }, [api, taskId, selection])

  return (
    <Dialog.Root open={selection !== null} onOpenChange={(open) => {
      if (!open) {
        setSelection(null)
        setLoaded(null)
      }
    }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-20 bg-ink/25" />
        <Dialog.Content
          data-side="right"
          className="fixed inset-y-0 right-0 z-30 flex w-full min-w-0 flex-col border-l border-line bg-canvas shadow-xl sm:w-[min(64rem,85vw)]"
        >
          <header className="flex items-center justify-between border-b border-line px-4 py-2">
            <Dialog.Title className="text-sm font-semibold">本轮变更</Dialog.Title>
            <Dialog.Description className="sr-only">选择文件查看差异</Dialog.Description>
            <Button asChild variant="ghost" size="sm" icon={<X />}>
              <Dialog.Close aria-label="关闭变更面板" />
            </Button>
          </header>
          {selection && (
            <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[220px_minmax(0,1fr)] md:grid-rows-1">
              <ul aria-label="变更文件" className="max-h-48 min-h-0 space-y-1 overflow-y-auto border-b border-line bg-sidebar p-2 md:max-h-none md:border-r md:border-b-0">
                {selection.changes.files.map((file) => (
                  <li key={file.id}>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-pressed={selection.file.id === file.id}
                      className="w-full justify-start text-left font-normal aria-pressed:bg-accent-soft"
                      onClick={() => setSelection({ changes: selection.changes, file })}
                    >
                      <span className="shrink-0 text-xs text-muted">{changeLabel[file.kind]}</span>
                      <code className="min-w-0 flex-1 truncate text-xs" title={file.path}>{file.path}</code>
                      <LineCounts additions={file.additions} deletions={file.deletions} />
                    </Button>
                  </li>
                ))}
              </ul>
              <section aria-label="文件差异" className="flex min-h-0 min-w-0 flex-col">
                <code className="block border-b border-line px-3 py-2 text-xs wrap-anywhere">
                  {selection.file.fromPath && selection.file.fromPath + " → "}{selection.file.path}
                </code>
                {!patch ? <p role="status" className="p-3 text-sm text-muted">正在读取变更…</p>
                  : "error" in patch ? <p role="alert" className="p-3 text-sm text-danger">{patch.error}</p>
                    : <pre tabIndex={0} className="min-h-0 flex-1 overflow-auto py-2 font-mono text-xs leading-5">
                      {patch.text.split(/\r?\n/).slice(2).map((line, index) => {
                        if (line.startsWith("@@")) return index > 0 ? <span key={index} aria-hidden="true" className="block h-2" /> : null

                        const marker = line[0]
                        if (marker !== " " && marker !== "+" && marker !== "-") return null
                        const Line = marker === "+" ? "ins" : marker === "-" ? "del" : "span"
                        const color = marker === "+" ? "bg-positive/10 text-positive" : marker === "-" ? "bg-danger-soft text-danger" : ""
                        return (
                          <Line key={index} className={`block w-max min-w-full px-3 no-underline ${color}`}>
                            {line.slice(1) || " "}
                          </Line>
                        )
                      })}
                    </pre>}
              </section>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
