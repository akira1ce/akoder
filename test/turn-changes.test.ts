import assert from "node:assert/strict"
import { test } from "node:test"
import { summarizeChanges } from "../src/main/turn-changes.ts"

test("moving, deleting, and restoring a file at its original path leaves no net change", () => {
  const original = { path: "original.txt", text: "original\n" }
  const moved = { ...original, path: "moved.txt" }
  assert.deepEqual(summarizeChanges([
    { before: original, after: moved },
    { before: moved, after: null },
    { before: null, after: original },
  ]), [])
})

test("a rename chain preserves the original path and keeps intervening external edits separate", () => {
  const original = { path: "original.txt", text: "original\n" }
  const intermediate = { ...original, path: "intermediate.txt" }
  const moved = { ...original, path: "moved.txt" }
  assert.deepEqual(summarizeChanges([
    { before: original, after: intermediate },
    { before: intermediate, after: moved },
    { before: { ...moved, text: "external\n" }, after: { ...moved, text: "edited\n" } },
  ]).map(({ kind, fromPath, path }) => [kind, fromPath, path]), [
    ["renamed", "original.txt", "moved.txt"],
    ["modified", undefined, "moved.txt"],
  ])
})
