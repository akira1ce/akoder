import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { composerPrompt } from "../src/renderer/workbench/utils/composer-content.ts"
import { useWorkbench, workbenchActions } from "../src/renderer/workbench/store.ts"
import type { Activity, TaskUpdate } from "../src/shared/workbench.ts"

beforeEach(() => {
  useWorkbench.setState(useWorkbench.getInitialState(), true)
})

const first: TaskUpdate = {
  id: "a",
  title: "任务 A",
  workspace: "/work/a",
  createdAt: 1,
  revision: 4,
  status: "running",
  model: { providerId: "fixture", modelId: "latest" },
  context: null,
  entries: [{ id: "reply", role: "assistant", text: "最新回复", modelId: "latest" }],
  approval: null,
  truncated: false,
  queue: { steering: [], followUp: [] },
  error: null,
}

test("keeps the newest snapshot for each task when a read resolves after a stream update", () => {
  const second = { ...first, id: "b", revision: 1 }
  workbenchActions.receiveTask(first)
  workbenchActions.receiveTask(second)
  workbenchActions.receiveTask({ ...first, revision: 3, status: "idle", entries: [] })

  const { tasks, views } = useWorkbench.getState()
  assert.strictEqual(views.a, first)
  assert.strictEqual(views.b, second)
  assert.equal(tasks.find((item) => item.id === "a")?.status, "running")
})

test("initial history retains turns finished during its request and merges older pages once", () => {
  const recent: Activity = { id: "recent", role: "user", text: "Recent question" }
  const completed: Activity = { id: "finished", role: "user", text: "Finished while loading" }
  const older: Activity = { id: "older", role: "user", text: "Older question" }
  workbenchActions.beginHistory(first.id)
  workbenchActions.receiveTask({ ...first, revision: 5, status: "idle", entries: [completed] })
  const live = { ...first, revision: 6 }
  workbenchActions.receiveTask(live)
  workbenchActions.receiveTask(first, { entries: [recent], before: recent.id })

  const history = () => useWorkbench.getState().histories[first.id]?.page
  assert.equal(useWorkbench.getState().views[first.id], live)
  assert.deepEqual(history()?.entries, [recent, completed])
  const initial = history()
  workbenchActions.receiveTask({ ...live, revision: 7 })
  assert.equal(history(), initial)

  workbenchActions.prependHistory(first.id, recent.id, { entries: [older], before: null })
  workbenchActions.prependHistory(first.id, recent.id, { entries: [older], before: null })
  assert.deepEqual(history(), { entries: [older, recent, completed], before: null })
  workbenchActions.removeTask(first.id)
  assert.equal(history(), undefined)
})

test("keeps streamed task status when the initial task list arrives afterward", () => {
  workbenchActions.receiveTask(first)
  workbenchActions.load({
    user: "tester",
    workspaces: [{ path: "/work/a", name: "a" }],
    tasks: [{ id: "a", title: "任务 A", workspace: "/work/a", createdAt: 1, status: "idle" }],
  })

  const { tasks, selection } = useWorkbench.getState()
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0]?.status, "running")
  assert.deepEqual(selection, { kind: "session", id: "a" })
})

test("shows newly registered workspaces once even when they have no sessions", () => {
  const empty = { path: "/work/empty", name: "empty" }
  const added = { path: "/work/another", name: "another" }
  workbenchActions.load({
    user: "tester",
    workspaces: [empty],
    tasks: [],
  })
  workbenchActions.receiveWorkspace(added)
  workbenchActions.receiveWorkspace(empty)

  const { workspaces, tasks } = useWorkbench.getState()
  assert.deepEqual(workspaces.map((item) => item.path).sort(), ["/work/another", "/work/empty"])
  assert.deepEqual(tasks, [])
})

test("retains the selected session and separate unsent drafts as session updates arrive", () => {
  const second: TaskUpdate = { ...first, id: "b", title: "会话 B", status: "idle", revision: 1 }
  workbenchActions.receiveTask(first)
  workbenchActions.receiveTask(second)
  workbenchActions.select({ kind: "session", id: "a" })
  const file = { name: "截图.png", path: "/data/akoder files/fixture.png" }
  workbenchActions.updateDraft("a", { parts: ["检查 ", file] })
  workbenchActions.select({ kind: "session", id: "b" })
  workbenchActions.updateDraft("b", { parts: ["会话 B 草稿"] })
  workbenchActions.receiveTask({ ...second, status: "waiting", revision: 2 })

  const { selection, drafts, views } = useWorkbench.getState()
  assert.deepEqual(selection, { kind: "session", id: "b" })
  assert.deepEqual(drafts.a?.parts, ["检查 ", file])
  assert.equal(composerPrompt(drafts.a!.parts), '检查 "/data/akoder files/fixture.png"')
  assert.deepEqual(drafts.b?.parts, ["会话 B 草稿"])
  assert.equal(views.b?.status, "waiting")
})

test("deleting the selected session switches within its workspace and ignores late updates", () => {
  const second: TaskUpdate = { ...first, id: "b", status: "idle" }
  const other: TaskUpdate = { ...first, id: "c", workspace: "/work/c" }
  workbenchActions.receiveTask(second)
  workbenchActions.receiveTask(first)
  workbenchActions.receiveTask(other)
  workbenchActions.select({ kind: "session", id: first.id })
  workbenchActions.updateDraft(first.id, { parts: ["草稿"] })

  workbenchActions.removeTask(first.id)
  workbenchActions.receiveTask({ ...first, revision: first.revision + 1 })
  workbenchActions.updateDraft(first.id, { pending: null })

  const { selection, tasks, views, drafts } = useWorkbench.getState()
  assert.deepEqual(selection, { kind: "session", id: second.id })
  assert.deepEqual(tasks.map((item) => item.id), [other.id, second.id])
  assert.equal(views[first.id], undefined)
  assert.equal(drafts[first.id], undefined)

  workbenchActions.removeTask(second.id)
  assert.deepEqual(useWorkbench.getState().selection, { kind: "workspace", path: second.workspace })
})

test("only a background session that changed state raises a notice", () => {
  const running = { ...first, id: "a", status: "running" as const, revision: 1 }
  workbenchActions.select({ kind: "session", id: "b" })
  workbenchActions.receiveTask(running)
  workbenchActions.receiveTask({ ...running, status: "idle", revision: 2 })
  assert.deepEqual(useWorkbench.getState().notices.map((notice) => [notice.taskId, notice.kind]), [["a", "done"]])

  // Opening the session answers it.
  workbenchActions.select({ kind: "session", id: "a" })
  assert.deepEqual(useWorkbench.getState().notices, [])
})

test("a session the user is looking at, or one already announced, stays quiet", () => {
  const running = { ...first, id: "a", status: "running" as const, revision: 1 }
  workbenchActions.select({ kind: "session", id: "a" })
  workbenchActions.receiveTask(running)
  workbenchActions.receiveTask({ ...running, status: "idle", revision: 2 })
  assert.deepEqual(useWorkbench.getState().notices, [])

  workbenchActions.select({ kind: "session", id: "b" })
  workbenchActions.receiveTask({ ...running, revision: 3 })
  workbenchActions.receiveTask({ ...running, status: "waiting", revision: 4 })
  workbenchActions.receiveTask({ ...running, status: "running", revision: 5 })
  workbenchActions.receiveTask({ ...running, status: "waiting", revision: 6 })
  assert.deepEqual(useWorkbench.getState().notices.map((notice) => notice.kind), ["approval"])
})
