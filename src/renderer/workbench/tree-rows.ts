export interface TreeRow<T> {
  /** Full path of the row; for a compacted directory chain this is the deepest directory. */
  path: string
  /** Label to show; a chain like `src/main/utils` collapses into one row. */
  name: string
  depth: number
  kind: "dir" | "file"
  /** The file a file row stands for. */
  item?: T
  /** Leaves underneath a directory. */
  files: number
}

interface Dir<T> {
  name: string
  path: string
  children: Map<string, Dir<T>>
  item?: T
  files: number
}

function build<T>(items: readonly T[], pathOf: (item: T) => string) {
  const root: Dir<T> = { name: "", path: "", children: new Map(), files: 0 }
  for (const item of items) {
    const parts = pathOf(item).split("/").filter(Boolean)
    let dir = root
    let path = ""
    dir.files += 1
    for (const [index, part] of parts.entries()) {
      path = path ? `${path}/${part}` : part
      let child = dir.children.get(part)
      if (!child) {
        child = { name: part, path, children: new Map(), files: 0 }
        dir.children.set(part, child)
      }
      child.files += 1
      if (index === parts.length - 1) child.item = item
      dir = child
    }
  }
  return root
}

/** Directories first, then files, each by name. */
function ordered<T>(dir: Dir<T>) {
  return [...dir.children.values()].sort((a, b) => {
    const difference = Number(b.children.size > 0) - Number(a.children.size > 0)
    return difference || a.name.localeCompare(b.name)
  })
}

/**
 * Flattens a batch of paths into the rows a tree view draws. `isOpen` decides which directories
 * show their children, so collapsing is just a matter of answering false for that path.
 */
export function treeRows<T>(items: readonly T[], pathOf: (item: T) => string, isOpen: (path: string) => boolean): TreeRow<T>[] {
  const rows: TreeRow<T>[] = []
  const walk = (dir: Dir<T>, depth: number) => {
    for (const child of ordered(dir)) {
      if (!child.children.size) {
        rows.push({ path: child.path, name: child.name, depth, kind: "file", item: child.item, files: 1 })
        continue
      }
      // A directory holding a single directory of its own reads better as one row: `src/main`.
      let last = child
      let name = child.name
      while (last.children.size === 1) {
        const only = [...last.children.values()][0]
        if (!only.children.size) break
        last = only
        name += `/${only.name}`
      }
      rows.push({ path: last.path, name, depth, kind: "dir", files: last.files })
      if (isOpen(last.path)) walk(last, depth + 1)
    }
  }
  walk(build(items, pathOf), 0)
  return rows
}
