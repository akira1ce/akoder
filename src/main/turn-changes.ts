import type { SessionEntry } from "@earendil-works/pi-coding-agent"
import { FILE_HEADERS_ONLY, formatPatch, structuredPatch } from "diff"
import type { ChangedFile } from "../shared/workbench.ts"

interface FileVersion {
  path: string
  text: string
}

export interface FileCommit {
  before: FileVersion | null
  after: FileVersion | null
}

export type StoredFileChange = ChangedFile & { patch: string }

export const turnChangesType = "akoder:turn-changes"

function headerPath(path: string) {
  return /[\r\n\t]/.test(path) ? JSON.stringify(path) : path
}

function diffFile({ before, after }: FileCommit) {
  return structuredPatch(
    headerPath(before?.path ?? "/dev/null"),
    headerPath(after?.path ?? "/dev/null"),
    before?.text ?? "",
    after?.text ?? "",
  )
}

export function formatFileCommit(commit: FileCommit): string {
  return formatPatch(diffFile(commit), FILE_HEADERS_ONLY)
}

export function summarizeChanges(commits: readonly FileCommit[]): StoredFileChange[] {
  type PathChange = FileCommit & { origin?: PathChange }
  const changes: PathChange[] = []
  const currentPaths = new Map<string, PathChange>()

  function record(path: string, before: FileVersion | null, after: FileVersion | null) {
    let change = currentPaths.get(path)
    // A different preimage means the file also changed outside this tool.
    if (!change || change.after?.text !== before?.text) {
      change = { before, after }
      if (before) change.origin = change
      changes.push(change)
      currentPaths.set(path, change)
    }
    change.after = after
    return change
  }

  for (const { before, after } of commits) {
    if (before && after && before.path !== after.path) {
      const source = record(before.path, before, null)
      const destination = record(after.path, null, after)
      destination.origin = source.origin
      source.origin = undefined
    } else {
      const file = before ?? after
      if (file) {
        const change = record(file.path, before, after)
        if (!after) change.origin = undefined
      }
    }
  }

  const renames = new Map<PathChange, PathChange>()
  for (const change of changes) {
    const origin = change.origin
    if (origin?.before && !origin.after && !change.before && change.after) {
      renames.set(origin, change)
    }
  }
  const destinations = new Set(renames.values())

  const files: StoredFileChange[] = []
  for (const change of changes) {
    if (destinations.has(change)) continue
    const { before } = change
    const { after } = renames.get(change) ?? change
    if (before?.path === after?.path && before?.text === after?.text) continue
    const file = after ?? before
    if (!file) continue
    const rename = before && after && before.path !== after.path ? before.path : undefined
    const diff = diffFile({ before, after })
    let additions = 0
    let deletions = 0
    for (const hunk of diff.hunks) {
      for (const line of hunk.lines) {
        if (line.startsWith("+")) additions++
        if (line.startsWith("-")) deletions++
      }
    }
    files.push({
      id: String(files.length),
      path: file.path,
      kind: !before ? "added" : !after ? "deleted" : rename ? "renamed" : "modified",
      ...(rename && { fromPath: rename }),
      additions,
      deletions,
      patch: formatPatch(diff, FILE_HEADERS_ONLY),
    })
  }
  return files
}

export function storedTurnChanges(entry: SessionEntry | undefined): StoredFileChange[] {
  if (entry?.type !== "custom" || entry.customType !== turnChangesType || !Array.isArray(entry.data)) return []
  return entry.data.filter((file): file is StoredFileChange =>
    file !== null && typeof file === "object"
    && typeof file.id === "string" && typeof file.path === "string" && typeof file.patch === "string"
    && (file.fromPath === undefined || typeof file.fromPath === "string")
    && ["added", "modified", "deleted", "renamed"].includes(file.kind)
    && Number.isSafeInteger(file.additions) && file.additions >= 0
    && Number.isSafeInteger(file.deletions) && file.deletions >= 0,
  )
}
