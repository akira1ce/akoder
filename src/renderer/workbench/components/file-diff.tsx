import * as Dialog from "@animate-ui/react/primitives/radix-ui/dialog"
import { ChevronLeft, ChevronRight, X } from "lucide-react"
import { useEffect, useState } from "react"
import type { ChangedFile, WorkbenchApi } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"
import { errorText } from "../../error-text.ts"
import { PatchView } from "./patch-view.tsx"

/** Shared by the list, the dialog header and the commit summary. */
export const changeLabel = {
  added: "新增",
  modified: "修改",
  deleted: "删除",
  renamed: "重命名",
} satisfies Record<ChangedFile["kind"], string>

export function fileName(file: ChangedFile) {
  return file.fromPath === undefined ? file.path : `${file.fromPath} → ${file.path}`
}

export function LineCounts({ additions, deletions }: Pick<ChangedFile, "additions" | "deletions">) {
  return (
    <span className="flex shrink-0 items-center gap-2 font-mono text-xs">
      <span className="text-positive">+{additions}</span>
      <span className="text-danger">−{deletions}</span>
    </span>
  )
}

/**
 * A batch of changed files. Diffs open in a dialog rather than inline, so the list stays a list —
 * which is where a tree will go later without touching any caller.
 */
export function FileDiffList({ files, onOpen }: { files: readonly ChangedFile[]; onOpen(index: number): void }) {
  return (
    <ul aria-label="变更文件" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain p-1.5">
      {files.map((file, index) => (
        <li key={file.id}>
          <button
            type="button"
            onClick={() => onOpen(index)}
            title={fileName(file)}
            className="flex min-h-8 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px] hover:bg-surface focus-visible:-outline-offset-2"
          >
            <span className="w-8 shrink-0 text-xs text-muted">{changeLabel[file.kind]}</span>
            <code className="min-w-0 flex-1 truncate text-xs">{fileName(file)}</code>
            <LineCounts additions={file.additions} deletions={file.deletions} />
          </button>
        </li>
      ))}
    </ul>
  )
}

type FilePatchData = { text: string } | { error: string }

function hasHunks(patch: string) {
  return patch.split(/\r?\n/).slice(2).some((line) => line.startsWith("@@"))
}

/** One file's diff, as large as the window allows, with the batch's neighbours one click away. */
export function DiffDialog({ api, taskId, changesId, files, index, onIndex, onClose }: {
  api: WorkbenchApi
  taskId: string
  changesId: string
  files: readonly ChangedFile[]
  /** Which file is open; `null` keeps the dialog closed. */
  index: number | null
  onIndex(index: number): void
  onClose(): void
}) {
  const file = index === null ? undefined : files[index]
  const [patch, setPatch] = useState<FilePatchData | undefined>(undefined)

  // Loaded per opening: one diff at a time, so a large batch costs nothing until it is read.
  useEffect(() => {
    if (!file) return
    let active = true
    setPatch(undefined)
    api.getChangeDiff(taskId, changesId, file.id).then(
      (text) => { if (active) setPatch({ text }) },
      (cause) => { if (active) setPatch({ error: errorText(cause, "无法读取变更。") }) },
    )
    return () => { active = false }
  }, [api, taskId, changesId, file?.id])

  return (
    <Dialog.Root open={file !== undefined} onOpenChange={(open) => { if (!open) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-20 bg-overlay" />
        <Dialog.Content className="fixed inset-0 z-30 m-auto flex h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-5xl flex-col overflow-hidden rounded-xl border border-line bg-canvas shadow-xl outline-none">
          <header className="flex shrink-0 items-center gap-x-2 border-b border-line px-3 py-2">
            <Dialog.Title className="sr-only">{file ? fileName(file) : "文件差异"}</Dialog.Title>
            <Dialog.Description className="sr-only">本轮变更中该文件的逐行差异。</Dialog.Description>
            {file && (
              <>
                <span className="shrink-0 text-xs text-muted">{changeLabel[file.kind]}</span>
                <code className="min-w-0 flex-1 truncate text-[13px]">{fileName(file)}</code>
                <LineCounts additions={file.additions} deletions={file.deletions} />
              </>
            )}
            <div className="ml-2 flex shrink-0 items-center gap-0.5">
              <Button variant="ghost" size="sm" icon={<ChevronLeft />} aria-label="上一个文件" title="上一个文件"
                disabled={!index} onClick={() => { if (index) onIndex(index - 1) }} />
              <Button variant="ghost" size="sm" icon={<ChevronRight />} aria-label="下一个文件" title="下一个文件"
                disabled={index === null || index >= files.length - 1} onClick={() => { if (index !== null) onIndex(index + 1) }} />
              <Dialog.Close asChild>
                <Button variant="ghost" size="sm" icon={<X />} aria-label="关闭" title="关闭（Esc）" />
              </Dialog.Close>
            </div>
          </header>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {!patch ? (
              <p role="status" className="px-4 py-6 text-sm text-muted">正在读取变更…</p>
            ) : "error" in patch ? (
              <p role="alert" className="px-4 py-6 text-sm text-danger wrap-anywhere">{patch.error}</p>
            ) : hasHunks(patch.text) ? (
              <PatchView patch={patch.text} path={file?.path} className="min-h-0 flex-1" />
            ) : (
              <p className="px-4 py-6 text-sm text-muted">无文本差异</p>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
