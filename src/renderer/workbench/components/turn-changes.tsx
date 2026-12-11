import * as Collapsible from "@animate-ui/react/primitives/radix-ui/collapsible"
import { ChevronRight, FileDiff, ListChevronsUpDown, X } from "lucide-react"
import { memo, useEffect, useRef, useState } from "react"
import type { ChangedFile, TurnChanges, WorkbenchApi } from "../../../shared/workbench.ts"
import { Button } from "../../components/button.tsx"
import { errorText } from "../../error-text.ts"
import { TurnCommitDialog } from "./turn-commit-dialog.tsx"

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

function TurnLineCounts({ files }: { files: readonly ChangedFile[] }) {
  return <LineCounts additions={files.reduce((sum, file) => sum + file.additions, 0)}
    deletions={files.reduce((sum, file) => sum + file.deletions, 0)} />
}

export function TurnChangesRow({ changes, onOpen }: { changes: TurnChanges; onOpen(): void }) {
  const count = new Set(changes.files.map((file) => file.path)).size
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line px-3 py-1.5 text-sm">
      <FileDiff size={16} className="shrink-0 text-muted" aria-hidden="true" />
      <span className="font-medium">本轮变更 · {count} 个文件</span>
      <TurnLineCounts files={changes.files} />
      <Button variant="ghost" size="sm" className="ml-auto text-xs" onClick={onOpen}>查看变更</Button>
    </li>
  )
}

export function DiffDivider({ size, setSize }: { size: number; setSize(size: number): void }) {
  const drag = useRef<{ start: number; extent: number; size: number }>(null)
  const min = 28
  const max = 72
  const resize = (value: number) => setSize(Math.min(max, Math.max(min, Math.round(value))))
  return (
    <div role="separator" tabIndex={0} aria-label="调整变更面板大小" aria-controls="workbench-diff"
      aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={size}
      className="relative z-10 w-px shrink-0 touch-none cursor-col-resize select-none bg-line before:absolute before:-inset-x-1 before:inset-y-0 hover:bg-accent focus-visible:bg-accent"
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.currentTarget.parentElement) return
        const rect = event.currentTarget.parentElement.getBoundingClientRect()
        drag.current = { start: event.clientX, extent: rect.width, size }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        const start = drag.current
        if (!start || !event.currentTarget.hasPointerCapture(event.pointerId)) return
        resize(start.size + (start.start - event.clientX) * 100 / start.extent)
      }}
      onLostPointerCapture={() => { drag.current = null }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") resize(size + 3)
        else if (event.key === "ArrowRight") resize(size - 3)
        else if (event.key === "Home") resize(min)
        else if (event.key === "End") resize(max)
        else return
        event.preventDefault()
      }}
    />
  )
}

function fileName(file: ChangedFile) {
  return file.fromPath === undefined ? file.path : `${file.fromPath} → ${file.path}`
}

type FilePatchData = { text: string } | { error: string }

const FilePatch = memo(function FilePatch({ patch }: { patch: FilePatchData | undefined }) {
  if (!patch) return <p role="status" className="p-3 text-sm text-muted">正在读取变更…</p>
  if ("error" in patch) return <p role="alert" className="p-3 text-sm text-danger">{patch.error}</p>
  const lines = patch.text.split(/\r?\n/).slice(2)
  if (!lines.some((line) => line.startsWith("@@"))) return <p className="p-3 text-sm text-muted">无文本差异</p>
  return (
    <pre tabIndex={0} aria-label="文件差异" className="min-h-0 flex-1 overflow-auto py-2 font-mono text-xs leading-5 focus-visible:-outline-offset-2">
      {lines.map((line, index) => {
        if (line.startsWith("@@")) return index > 0 ? <span key={index} aria-hidden="true" className="block h-2" /> : null
        const marker = line[0]
        if (marker !== " " && marker !== "+" && marker !== "-") return null
        const Line = marker === "+" ? "ins" : marker === "-" ? "del" : "span"
        const color = marker === "+" ? "bg-positive/10 text-positive" : marker === "-" ? "bg-danger-soft text-danger" : ""
        return <Line key={index} className={`block w-max min-w-full px-3 no-underline ${color}`}>{line.slice(1) || " "}</Line>
      })}
    </pre>
  )
})

interface PanelContentProps {
  api: WorkbenchApi
  taskId: string
  changes: TurnChanges | undefined
  latest: boolean
  busy: boolean
  loading: boolean
  onClose(): void
}

function PanelContent({ api, taskId, changes, latest, busy, loading, onClose }: PanelContentProps) {
  const [openFiles, setOpenFiles] = useState(() => new Set<string>())
  const [selected, setSelected] = useState(changes?.files[0]?.id)
  const [patches, setPatches] = useState<ReadonlyMap<string, FilePatchData>>(() => new Map())
  const files = changes?.files ?? []

  useEffect(() => {
    if (!changes) return
    let active = true
    setPatches(new Map())
    for (const file of changes.files) {
      api.getChangeDiff(taskId, changes.id, file.id).then(
        (text) => {
          if (!active) return
          setPatches((current) => {
            if (current.has(file.id)) return current
            const next = new Map(current)
            next.set(file.id, { text })
            return next
          })
        },
        (cause) => {
          if (!active) return
          setPatches((current) => {
            if (current.has(file.id)) return current
            const next = new Map(current)
            next.set(file.id, { error: errorText(cause, "无法读取变更。") })
            return next
          })
        },
      )
    }
    return () => { active = false }
  }, [api, taskId, changes?.id])
  const singleFileView = new Set(files.map((file) => file.path)).size > 20
  const selectedFile = files.find((file) => file.id === selected)
  const allOpen = files.length > 0 && files.every((file) => openFiles.has(file.id))

  function toggleAll() {
    setOpenFiles(allOpen ? new Set() : new Set(files.map((file) => file.id)))
  }

  function toggleFile(id: string, open: boolean) {
    setOpenFiles((current) => {
      const next = new Set(current)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })
  }

  return (
    <>
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-line px-3 py-2 [-webkit-app-region:drag]">
        <div className="flex items-center gap-2.5">
          <h2 id="workbench-diff-title" className="text-sm font-semibold">{latest ? "最后一轮变更" : "历史变更"}</h2>
          <TurnLineCounts files={files} />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1 [-webkit-app-region:no-drag]">
          {files.length > 0 && !singleFileView && (
            <Button variant="ghost" size="sm" icon={<ListChevronsUpDown />} title={allOpen ? "收起全部" : "展开全部"}
              aria-label={allOpen ? "收起全部" : "展开全部"} onClick={toggleAll} />
          )}
          {latest && changes && <TurnCommitDialog api={api} taskId={taskId} changesId={changes.id} disabled={busy} />}
          <Button variant="ghost" size="sm" icon={<X />} aria-label="关闭变更面板" onClick={onClose} />
        </div>
      </header>
      {!changes ? (
        <p role="status" className="px-4 py-6 text-sm text-muted">{loading ? "正在读取变更…" : "本轮无文件变更"}</p>
      ) : singleFileView ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(7rem,35%)_minmax(0,1fr)]">
          <ul aria-label="变更文件" className="min-h-0 space-y-0.5 overflow-y-auto border-r border-line bg-sidebar p-1.5">
            {files.map((file) => (
              <li key={file.id}>
                <Button variant="ghost" size="sm" aria-pressed={file.id === selected} title={fileName(file)}
                  className="w-full justify-start text-left font-normal aria-pressed:bg-accent-soft"
                  onClick={() => setSelected(file.id)}>
                  <code className="min-w-0 flex-1 truncate text-xs">{file.path}</code>
                  <LineCounts additions={file.additions} deletions={file.deletions} />
                </Button>
              </li>
            ))}
          </ul>
          {selectedFile && (
            <section aria-label={fileName(selectedFile)} className="flex min-h-0 min-w-0 flex-col">
              <div className="flex shrink-0 items-start gap-2 border-b border-line px-3 py-2 text-xs">
                <span className="shrink-0 text-muted">{changeLabel[selectedFile.kind]}</span>
                <code className="wrap-anywhere">{fileName(selectedFile)}</code>
              </div>
              <FilePatch key={selectedFile.id} patch={patches.get(selectedFile.id)} />
            </section>
          )}
        </div>
      ) : (
        <div aria-label="变更文件" className="min-h-0 flex-1 space-y-1.5 overflow-auto overscroll-contain p-2">
          {files.map((file) => (
            <Collapsible.Root key={file.id} open={openFiles.has(file.id)} onOpenChange={(open) => toggleFile(file.id, open)}
              className="overflow-hidden rounded-lg border border-line">
              <Button asChild variant="ghost" size="sm"
                icon={<ChevronRight className="size-3.5 text-muted group-data-[state=open]:rotate-90 motion-safe:transition-transform" />}
                className="group w-full justify-start rounded-none text-left font-normal focus-visible:-outline-offset-2">
                <Collapsible.Trigger title={fileName(file)}>
                  <span className="shrink-0 text-xs text-muted">{changeLabel[file.kind]}</span>
                  <code className="min-w-0 flex-1 truncate text-xs">{fileName(file)}</code>
                  <LineCounts additions={file.additions} deletions={file.deletions} />
                </Collapsible.Trigger>
              </Button>
              <Collapsible.Content forceMount className="overflow-hidden">
                <div className="border-t border-line bg-surface">
                  <FilePatch patch={patches.get(file.id)} />
                </div>
              </Collapsible.Content>
            </Collapsible.Root>
          ))}
        </div>
      )}
    </>
  )
}

export function ChangeDiffPanel({ size, ...props }: PanelContentProps & { size: number }) {
  return (
    <aside id="workbench-diff" aria-labelledby="workbench-diff-title" style={{ flexBasis: `${size}%` }}
      className="flex min-h-0 min-w-0 shrink-0 flex-col overflow-hidden bg-canvas">
      <PanelContent key={`${props.latest}:${props.changes?.id ?? ""}`} {...props} />
    </aside>
  )
}
