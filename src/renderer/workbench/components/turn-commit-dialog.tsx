import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog"
import { GitCommitHorizontal, Sparkles } from "lucide-react"
import { useEffect, useState } from "react"
import type { TurnCommitPreview, WorkbenchApi } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"
import { errorText } from "../../error-text.ts"

interface CommitProps {
  api: WorkbenchApi
  taskId: string
  changesId: string
}

export function TurnCommitDialog({ disabled, ...props }: CommitProps & { disabled: boolean }) {
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!submitting) setOpen(next) }}>
      <Button asChild variant="ghost" size="sm" icon={<GitCommitHorizontal />} disabled={disabled}>
        <Dialog.Trigger aria-label="提交本轮变更" title="提交" />
      </Button>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-20 bg-overlay" />
        <Dialog.Content className="fixed inset-0 z-30 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl border border-line bg-canvas p-5 shadow-xl sm:p-6">
          <Dialog.Title className="text-base font-semibold">提交本轮变更</Dialog.Title>
          <Dialog.Description className="mt-1.5 text-sm text-muted">核对本轮文件并创建本地提交。</Dialog.Description>
          {open && <CommitForm {...props} submitting={submitting} setSubmitting={setSubmitting} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function CommitForm({ api, taskId, changesId, submitting, setSubmitting }: CommitProps & {
  submitting: boolean; setSubmitting(submitting: boolean): void
}) {
  const [preview, setPreview] = useState<TurnCommitPreview | null>(null)
  const [message, setMessage] = useState("")
  const [generating, setGenerating] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const commit = result ?? preview?.commit ?? null

  useEffect(() => {
    let active = true
    api.previewTurnCommit(taskId, changesId).then(
      (next) => { if (active) setPreview(next) },
      (cause) => { if (active) setError(errorText(cause, "无法读取 Git 提交预览。")) },
    )
    return () => { active = false }
  }, [api, taskId, changesId, attempt])

  async function generate() {
    if (!preview || commit || generating || submitting) return
    setGenerating(true)
    setError(null)
    try {
      setMessage(await api.generateTurnCommitMessage(taskId, changesId, preview.revision))
    } catch (cause) {
      setError(errorText(cause, "无法生成提交消息。"))
    } finally {
      setGenerating(false)
    }
  }

  async function submit() {
    if (!preview || commit || submitting || generating || !message.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      setResult(await api.commitTurn(taskId, changesId, preview.revision, message))
    } catch (cause) {
      setError(errorText(cause, "无法提交。"))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={(event) => { event.preventDefault(); void submit() }}>
      {preview ? (
        <div className="space-y-2.5 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
            <dt className="text-muted">本地分支</dt><dd className="font-mono wrap-anywhere">{preview.branch}</dd>
          </dl>
          <ul tabIndex={0} aria-label="待提交文件" className="max-h-28 space-y-0.5 overflow-auto border-t border-line pt-2 font-mono text-xs wrap-anywhere">
            {preview.files.map((file) => <li key={file}>{file}</li>)}
          </ul>
        </div>
      ) : !error && <p role="status" className="text-sm text-muted">正在核对本轮变更…</p>}
      {preview && !commit && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="turn-commit-message" className="text-sm font-medium">提交消息</label>
            <Button variant="ghost" size="sm" icon={<Sparkles />} disabled={generating || submitting} onClick={() => { void generate() }}>
              {generating ? "正在生成…" : "AI 生成"}
            </Button>
          </div>
          <textarea id="turn-commit-message" value={message} onChange={(event) => setMessage(event.target.value)}
            placeholder="fix(scope): summary" maxLength={4096} rows={3} disabled={generating || submitting}
            className="block min-h-20 w-full resize-y rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-sm placeholder:text-muted" />
        </div>
      )}
      {commit && (
        <p role="status" className="text-sm text-positive">已创建本地提交 <code>{commit.slice(0, 8)}</code></p>
      )}
      {error && <p role="alert" className="max-h-32 overflow-auto text-sm whitespace-pre-wrap text-danger wrap-anywhere">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button asChild variant="outline" disabled={submitting}>
          <Dialog.Close>{commit ? "关闭" : "取消"}</Dialog.Close>
        </Button>
        {error && !preview && (
          <Button onClick={() => { setError(null); setAttempt((value) => value + 1) }}>重新核对</Button>
        )}
        {preview && !commit && (
          <Button htmlType="submit" disabled={submitting || generating || !message.trim()}>
            {submitting ? "提交中…" : "提交"}
          </Button>
        )}
      </div>
    </form>
  )
}
