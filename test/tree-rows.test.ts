import assert from "node:assert/strict"
import { test } from "node:test"
import { treeRows } from "../src/renderer/workbench/utils/tree-rows.ts"

const files = (paths: string[]) => paths.map((path) => ({ path }))
const layout = (paths: string[], open = true) =>
  treeRows(files(paths), (file) => file.path, () => open).map((row) => `${"  ".repeat(row.depth)}${row.name}${row.kind === "dir" ? "/" : ""}`)

test("orders directories before files and keeps the payload on file rows", () => {
  const rows = treeRows(files(["b.ts", "src/a.ts", "a.md"]), (file) => file.path, () => true)
  assert.deepEqual(rows.map((row) => [row.name, row.kind, row.depth, row.files]), [
    ["src", "dir", 0, 1],
    ["a.ts", "file", 1, 1],
    ["a.md", "file", 0, 1],
    ["b.ts", "file", 0, 1],
  ])
  assert.equal(rows[1].item?.path, "src/a.ts")
})

test("a chain of single-child directories collapses into one row", () => {
  assert.deepEqual(layout(["src/main/utils/deep/file.ts", "src/index.ts"]), [
    "src/",
    "  main/utils/deep/",
    "    file.ts",
    "  index.ts",
  ])
})

test("collapsing a directory hides its subtree, and a collapsed chain still knows its own path", () => {
  const collapsed = ["src/main/utils/deep"]
  const rows = treeRows(files(["src/main/utils/deep/file.ts", "src/index.ts"]), (file) => file.path,
    (path) => !collapsed.includes(path))
  // `src` and `src/main/utils/deep` are the two visible directories: the chain is keyed by its deepest path.
  assert.deepEqual(rows.map((row) => [row.name, row.path, row.kind]), [
    ["src", "src", "dir"],
    ["main/utils/deep", "src/main/utils/deep", "dir"],
    ["index.ts", "src/index.ts", "file"],
  ])
  const open = treeRows(files(["src/main/utils/deep/file.ts"]), (file) => file.path, () => true)
  assert.equal(open[0].path, "src/main/utils/deep")
})

test("a directory whose only child is a file is not compacted into it", () => {
  assert.deepEqual(layout(["docs/readme.md"]), ["docs/", "  readme.md"])
})

test("an empty batch has no rows", () => {
  assert.deepEqual(treeRows([], (file: { path: string }) => file.path, () => true), [])
})
