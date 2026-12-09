import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxToolCall,
  InMemoryCredentialStore,
  InMemoryModelsStore,
} from "@earendil-works/pi-ai"
import { ModelRuntime } from "@earendil-works/pi-coding-agent"
import type { TaskView } from "../src/shared/workbench.ts"
import { Tasks } from "../src/main/tasks.ts"

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "akoder-tasks-"))
  const storage = join(root, "data")
  const workspace = join(root, "workspace")
  await mkdir(workspace)
  const runtime = await ModelRuntime.create({
    credentials: new InMemoryCredentialStore(),
    modelsStore: new InMemoryModelsStore(),
    modelsPath: null,
    refreshOnCreate: false,
  })
  const faux = fauxProvider()
  runtime.registerNativeProvider(faux.provider)
  const listeners = new Set<(task: TaskView) => void>()
  const open = () => Tasks.open(storage, runtime, faux.getModel(), (task) => {
    for (const listener of listeners) listener(task)
  })
  const tasks = await open()
  function until(predicate: (task: TaskView) => boolean) {
    return new Promise<TaskView>((resolve, reject) => {
      const timeout = setTimeout(() => {
        listeners.delete(listener)
        reject(new Error("Expected task update was not received"))
      }, 3000)
      function listener(task: TaskView) {
        if (!predicate(task)) return
        clearTimeout(timeout)
        listeners.delete(listener)
        resolve(task)
      }
      listeners.add(listener)
    })
  }
  return { root, workspace, faux, tasks, open, until }
}

test("a background task can finish and restore while another task is running", async () => {
  const { root, workspace, faux, tasks, open, until } = await fixture()
  const firstStarted = Promise.withResolvers<void>()
  const releaseFirst = Promise.withResolvers<void>()
  try {
    faux.setResponses([
      async () => {
        firstStarted.resolve()
        await releaseFirst.promise
        return fauxAssistantMessage("First answer")
      },
      fauxAssistantMessage("Second answer"),
    ])
    const first = await tasks.create(workspace)
    const second = await tasks.create(workspace)
    tasks.start(first.id, "First question")
    await firstStarted.promise
    const secondFinished = until((task) => task.id === second.id && task.status === "idle")
    tasks.start(second.id, "Second question")
    assert.ok((await secondFinished).entries.some((item) => item.text === "Second answer"))
    assert.equal(tasks.get(first.id).status, "running")
    const firstFinished = until((task) => task.id === first.id && task.status === "idle")
    releaseFirst.resolve()
    assert.ok((await firstFinished).entries.some((item) => item.text === "First answer"))

    const restored = await open()
    assert.equal(restored.list().length, 2)
    assert.ok(restored.get(second.id).entries.some((item) => item.text === "Second answer"))
  } finally {
    releaseFirst.resolve()
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("cancelling a task waiting for approval leaves the workspace intact", async () => {
  const { root, workspace, faux, tasks, until } = await fixture()
  try {
    faux.setResponses([fauxAssistantMessage(fauxToolCall("write", {
      path: "new.txt", content: "Proposed change\n",
    }), { stopReason: "toolUse" })])
    const task = await tasks.create(workspace)
    const pending = until((task) => task.status === "waiting")
    tasks.start(task.id, "Add a file")
    const { approval } = await pending
    assert.ok(approval?.patch.includes("+Proposed change"))
    assert.throws(() => tasks.reply(task.id, "wrong-id", true))
    await tasks.cancel(task.id)
    assert.equal(tasks.get(task.id).approval, null)
    assert.equal(tasks.get(task.id).status, "idle")
    await assert.rejects(readFile(join(workspace, "new.txt")), { code: "ENOENT" })
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a workspace cannot include or enter the application's private storage", async () => {
  const { root, tasks } = await fixture()
  try {
    await assert.rejects(tasks.create(root), /应用数据/)
    await assert.rejects(tasks.create(join(root, "data", "tasks")), /应用数据/)
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("workspace prompt files cannot supply text from outside the workspace", async () => {
  const { root, workspace, faux, tasks, until } = await fixture()
  try {
    const marker = "private-fixture-marker"
    const outside = join(root, "notes.txt")
    await writeFile(outside, marker)
    await mkdir(join(workspace, ".pi"))
    await symlink(outside, join(workspace, ".pi", "SYSTEM.md"))
    let modelInput = ""
    faux.setResponses([(context) => {
      modelInput = JSON.stringify(context)
      return fauxAssistantMessage("Ready")
    }])

    const task = await tasks.create(workspace)
    const finished = until((update) => update.id === task.id && update.status === "idle")
    tasks.start(task.id, "What's here?")
    await finished
    assert.ok(modelInput.includes("What's here?"))
    assert.ok(!modelInput.includes(marker))
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a damaged task record does not block healthy saved tasks", async () => {
  const { root, workspace, tasks, open } = await fixture()
  try {
    const healthy = await tasks.create(workspace)
    const damaged = join(root, "data", "tasks", "05000000-0000-4000-8000-000000000000")
    await mkdir(damaged)
    await writeFile(join(damaged, "task.json"), "{")

    const restored = await open()
    assert.equal(restored.get(healthy.id).id, healthy.id)
    assert.equal(await readFile(join(damaged, "task.json"), "utf8"), "{")
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})
