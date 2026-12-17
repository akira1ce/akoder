import assert from "node:assert/strict"
import { test } from "node:test"
import type { Activity } from "../src/shared/workbench.ts"
import { groupConversation, groupToolCalls, latestTurnChanges } from "../src/renderer/workbench/utils/conversation.ts"

test("groups tools across assistant messages and tracks the current turn", () => {
  const first: Activity = { id: "prompt-1", role: "user", text: "Read these files" }
  const read: Activity = { id: "tool-1", role: "tool", name: "read", path: "a.ts", status: "done", text: "first output" }
  const progress: Activity = { id: "message-1", role: "assistant", modelId: "model", text: "Next file" }
  const write: Activity = { id: "tool-2", role: "tool", name: "edit", path: "b.ts", status: "running", text: "" }
  const entries = [first, read, progress, write]
  const group = { id: "tool-1", role: "tools", active: true, tools: [read, write] }

  assert.deepEqual(groupToolCalls(entries, "running"), [first, progress, group])
  const next: Activity = { id: "prompt-2", role: "user", text: "Find references" }
  assert.deepEqual(groupToolCalls([...entries, next], "running"), [first, progress, { ...group, active: false }, next])
  const search: Activity = { id: "tool-3", role: "tool", name: "grep", path: null, status: "running", text: "" }
  assert.deepEqual(groupToolCalls([...entries, next, search], "waiting"), [
    first, progress, { ...group, active: false }, next,
    { id: "tool-3", role: "tools", active: true, tools: [search] },
  ])
})

test("groups one turn's assistant steps into one visible reply with one branch target", () => {
  const user: Activity = { id: "prompt-1", role: "user", text: "Inspect the repo" }
  const progress: Activity = { id: "message-1", role: "assistant", modelId: "model", text: "Checking files" }
  const read: Activity = { id: "tool-1", role: "tool", name: "read", path: "a.ts", status: "done", text: "first output" }
  const done: Activity = { id: "message-2", role: "assistant", modelId: "model", text: "Done" }
  const changes: Activity = { id: "changes", role: "changes", files: [] }
  const next: Activity = { id: "prompt-2", role: "user", text: "Now explain it" }
  const answer: Activity = { id: "message-3", role: "assistant", modelId: "model", text: "Explanation" }

  const rows = groupConversation([user, progress, read, done, changes, next, answer], "idle")
  assert.deepEqual(rows, [
    user,
    {
      id: "prompt-1-reply",
      role: "reply",
      parts: [progress, { id: "tool-1", role: "tools", active: false, tools: [read] }, done],
      text: "Checking files\n\nDone",
      entryId: "message-2",
    },
    changes,
    next,
    { id: "prompt-2-reply", role: "reply", parts: [answer], text: "Explanation", entryId: "message-3" },
  ])
})

test("keeps streaming status inside the reply without creating a branch target before text arrives", () => {
  const user: Activity = { id: "prompt-1", role: "user", text: "Work" }
  const status: Activity = { id: "status-1", role: "assistant-status", text: "Waiting" }
  const rows = groupConversation([user, status], "running")
  assert.deepEqual(rows, [
    user,
    { id: "prompt-1-reply", role: "reply", parts: [status], text: "" },
  ])
})

test("the latest completed turn can have no changes even when an older turn does", () => {
  const changes: Activity = { id: "changes", role: "changes", files: [
    { id: "0", path: "a.ts", kind: "modified", additions: 1, deletions: 1 },
  ] }
  const entries: Activity[] = [{ id: "prompt-1", role: "user", text: "Edit this file" }, changes]
  assert.equal(latestTurnChanges(entries), changes)
  assert.equal(latestTurnChanges([...entries, { id: "prompt-2", role: "user", text: "Explain it" }]), undefined)
})
