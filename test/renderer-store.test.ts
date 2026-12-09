import assert from "node:assert/strict"
import { beforeEach, test } from "node:test"
import { useWorkbench, workbenchActions } from "../src/renderer/workbench-store.ts"
import type { TaskView } from "../src/shared/workbench.ts"

beforeEach(() => {
  useWorkbench.setState(useWorkbench.getInitialState(), true)
})

const first: TaskView = {
  id: "a",
  title: "任务 A",
  workspace: "/work/a",
  createdAt: 1,
  revision: 4,
  status: "running",
  entries: [{ id: "reply", role: "assistant", text: "最新回复" }],
  approval: null,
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

test("keeps streamed task status when the initial task list arrives afterward", () => {
  workbenchActions.receiveTask(first)
  workbenchActions.load({
    workspaces: [{ path: "/work/a", name: "a" }],
    tasks: [{ id: "a", title: "任务 A", workspace: "/work/a", createdAt: 1, status: "idle" }],
    model: { name: "DeepSeek", modelId: "deepseek-chat", configured: true },
  })

  const { tasks, model } = useWorkbench.getState()
  assert.equal(tasks.length, 1)
  assert.equal(tasks[0]?.status, "running")
  assert.equal(model?.configured, true)
})

test("shows newly registered workspaces once even when they have no sessions", () => {
  const empty = { path: "/work/empty", name: "empty" }
  const added = { path: "/work/another", name: "another" }
  workbenchActions.load({
    workspaces: [empty],
    tasks: [],
    model: { name: "DeepSeek", modelId: "deepseek-flash", configured: true },
  })
  workbenchActions.receiveWorkspace(added)
  workbenchActions.receiveWorkspace(empty)

  const { workspaces, tasks } = useWorkbench.getState()
  assert.deepEqual(workspaces.map((item) => item.path).sort(), ["/work/another", "/work/empty"])
  assert.deepEqual(tasks, [])
})
