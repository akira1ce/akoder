import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxText,
  fauxToolCall,
  InMemoryCredentialStore,
  InMemoryModelsStore,
} from "@earendil-works/pi-ai"
import { ModelRuntime, SessionManager } from "@earendil-works/pi-coding-agent"
import { applyPatch } from "diff"
import type { TaskUpdate } from "../src/shared/workbench.ts"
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
  const faux = fauxProvider({ models: [{ id: "fixture-small" }, { id: "vendor/model:free" }] })
  runtime.registerNativeProvider(faux.provider)
  const listeners = new Set<(task: TaskUpdate) => void>()
  const models = {
    defaultModel: () => ({ providerId: faux.provider.id, modelId: faux.getModel().id }),
    getModel: ({ providerId, modelId }: { providerId: string; modelId: string }) => {
      const model = runtime.getModel(providerId, modelId)
      return model ? { runtime, model } : undefined
    },
  }
  const open = () => Tasks.open(storage, models, (task) => {
    for (const listener of listeners) listener(task)
  })
  const tasks = await open()
  const createTask = async () => tasks.create((await tasks.addWorkspace(workspace)).path)
  function until(predicate: (task: TaskUpdate) => boolean) {
    return new Promise<TaskUpdate>((resolve, reject) => {
      const timeout = setTimeout(() => {
        listeners.delete(listener)
        reject(new Error("Expected task update was not received"))
      }, 3000)
      function listener(task: TaskUpdate) {
        if (!predicate(task)) return
        clearTimeout(timeout)
        listeners.delete(listener)
        resolve(task)
      }
      listeners.add(listener)
    })
  }
  return { root, workspace, faux, tasks, open, until, createTask }
}

test("a renamed session keeps its name across turns and restarts", async () => {
  const { root, faux, tasks, open, until, createTask } = await fixture()
  try {
    const task = await createTask()
    assert.equal(task.title, "新会话")
    const renamed = await tasks.rename(task.id, "  重构   use-event-emitter  ")
    assert.equal(renamed.title, "重构 use-event-emitter")
    await assert.rejects(tasks.rename(task.id, "   "), /不能为空/)
    await assert.rejects(tasks.rename(task.id, "x".repeat(81)), /80/)
    assert.equal((await open()).get(task.id).title, "重构 use-event-emitter")

    // A later prompt must not take the name back from the first message.
    faux.setResponses([fauxAssistantMessage("Done")])
    const finished = until((view) => view.id === task.id && view.status === "idle")
    tasks.start(task.id, "Do the work")
    await finished
    assert.equal(tasks.get(task.id).title, "重构 use-event-emitter")
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("flags a turn the model cut off at its output limit", async () => {
  const { root, faux, tasks, until, createTask } = await fixture()
  try {
    const task = await createTask()
    // A real length stop spends the whole output budget; below it the SDK would
    // treat the cut-off response as recoverable and retry instead.
    faux.setResponses([
      {
        ...fauxAssistantMessage("Half an ans", { stopReason: "length" }),
        usage: {
          input: 10, output: 1_000_000, cacheRead: 0, cacheWrite: 0, totalTokens: 1_000_010,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
      },
      fauxAssistantMessage("Finished answer"),
    ])
    const cut = until((view) => view.id === task.id && view.status === "idle")
    tasks.start(task.id, "Write something long")
    assert.equal((await cut).truncated, true)

    const finished = until((view) => view.id === task.id && view.status === "idle")
    tasks.start(task.id, "继续")
    assert.equal((await finished).truncated, false)
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("charges each turn's provider usage to its last reply", async () => {
  const { root, faux, tasks, until, createTask } = await fixture()
  try {
    const task = await createTask()
    // The faux provider estimates usage itself, so only counts and boundaries are asserted here.
    faux.setResponses([
      fauxAssistantMessage(fauxToolCall("ls", { path: "." }), { stopReason: "toolUse" }),
      fauxAssistantMessage("Done"),
    ])
    const finished = until((view) => view.id === task.id && view.status === "idle")
    tasks.start(task.id, "List the workspace")
    const first = await finished
    const reply = first.entries.findLast((entry) => entry.role === "assistant")
    assert.ok(reply?.role === "assistant")
    // A tool call plus the final answer: both requests resent the transcript.
    assert.equal(reply.usage?.requests, 2)
    assert.ok((reply.usage?.input ?? 0) + (reply.usage?.cacheRead ?? 0) > 0)
    assert.ok(first.entries.filter((entry) => entry.role === "user").every((entry) => !("usage" in entry)))

    faux.setResponses([fauxAssistantMessage("Again")])
    const second = until((view) => view.id === task.id && view.status === "idle")
    tasks.start(task.id, "Again")
    const again = (await second).entries.findLast((entry) => entry.role === "assistant")
    assert.ok(again?.role === "assistant")
    // The previous turn's spend must not carry over.
    assert.equal(again.usage?.requests, 1)
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("forking from an intermediate assistant reply keeps the whole turn and leaves the source intact", async () => {
  const { root, faux, tasks, until, createTask } = await fixture()
  try {
    faux.setResponses([
      fauxAssistantMessage([fauxText("Checking"), fauxToolCall("ls", { path: "." })], { stopReason: "toolUse" }),
      fauxAssistantMessage("Done"),
    ])
    const task = await createTask()
    const finished = until((view) => view.id === task.id && view.status === "idle")
    tasks.start(task.id, "Inspect")
    const completed = await finished
    const source = tasks.get(task.id)
    const progress = completed.entries.find((entry) => entry.role === "assistant" && entry.text === "Checking")
    assert.ok(progress)
    const forked = await tasks.fork(task.id, progress.id)
    const history = tasks.get(forked.id).history.entries
    const text = history.flatMap((entry) => "text" in entry && (entry.role === "user" || entry.role === "assistant") ? [entry.text] : [])
    assert.deepEqual(text, ["Inspect", "Checking", "Done"])
    assert.ok(history.some((entry) => entry.role === "tool" && entry.name === "ls"))
    assert.deepEqual(tasks.get(task.id).history, source.history)
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("refuses to fork a turn whose tool call has no result", async () => {
  const { root, tasks, open, createTask } = await fixture()
  let restored: Tasks | undefined
  try {
    const task = await createTask()
    const history = SessionManager.create(task.workspace, join(root, "data", "tasks", task.id, "session"))
    history.appendMessage({ role: "user", content: "Inspect", timestamp: 1 })
    const assistantId = history.appendMessage(fauxAssistantMessage([
      fauxText("Checking"), fauxToolCall("ls", { path: "." }),
    ], { stopReason: "toolUse" }))
    restored = await open()
    await assert.rejects(restored.fork(task.id, assistantId), /工具调用/)
    assert.equal(restored.list().length, 1)
  } finally {
    await restored?.close()
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("removing a workspace deletes its sessions but leaves the folder alone", async () => {
  const { root, faux, workspace, tasks, open, createTask } = await fixture()
  const otherPath = join(root, "other")
  try {
    await mkdir(otherPath, { recursive: true })
    const keep = await tasks.addWorkspace(await realpath(otherPath))
    await createTask()
    const other = await tasks.create(keep.path)
    assert.equal(tasks.listWorkspaces().length, 2)

    // `addWorkspace` stores the resolved path, which differs under /var → /private/var.
    const removed = await realpath(workspace)
    await tasks.removeWorkspace(removed)
    assert.deepEqual(tasks.listWorkspaces().map((item) => item.path), [keep.path])
    assert.deepEqual(tasks.list().map((item) => item.id), [other.id])
    assert.deepEqual((await open()).listWorkspaces().map((item) => item.path), [keep.path])
    assert.equal(await realpath(workspace), removed, "the project folder is untouched")
    assert.deepEqual(await readdir(join(root, "data", "tasks")), [other.id])

    // A running session blocks the removal instead of leaving a half-deleted workspace.
    const release = Promise.withResolvers<void>()
    faux.setResponses([async () => {
      await release.promise
      return fauxAssistantMessage("Done")
    }])
    tasks.start(other.id, "Long task")
    await new Promise((resolve) => setTimeout(resolve, 50))
    await assert.rejects(tasks.removeWorkspace(keep.path), /请先停止/)
    release.resolve()
    await tasks.cancel(other.id)
    assert.deepEqual(tasks.listWorkspaces().map((item) => item.path), [keep.path])
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("file mentions match abbreviated paths across directories and respect workspace ignores", async () => {
  const { root, workspace, tasks, createTask } = await fixture()
  try {
    const directory = "src/renderer/workbench/components"
    const path = `${directory}/workbench-header.tsx`
    await mkdir(join(workspace, directory), { recursive: true })
    await writeFile(join(workspace, path), "")
    await writeFile(join(workspace, directory, "workspace-sidebar.tsx"), "")
    await writeFile(join(workspace, ".gitignore"), "renderworkheader.tsx\n")
    await writeFile(join(workspace, "renderworkheader.tsx"), "ignored")
    await writeFile(join(root, "external.tsx"), "outside")
    await symlink(join(root, "external.tsx"), join(workspace, "external.tsx"))

    const task = await createTask()
    assert.equal((await tasks.searchFiles(task.id, "renderworkheader"))[0], path)
    assert.deepEqual(await tasks.searchFiles(task.id, "external"), [])
    assert.ok(!(await tasks.searchFiles(task.id, "")).includes("renderworkheader.tsx"))
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a pasted file is readable only in its session and is removed with that session", async () => {
  const { root, faux, tasks, until, createTask } = await fixture()
  try {
    const task = await createTask()
    const other = await createTask()
    const file = await tasks.saveAttachment(task.id, "example.txt", new TextEncoder().encode("pasted file contents").buffer)
    assert.equal(await readFile(file, "utf8"), "pasted file contents")

    async function runTool(id: string, name: string) {
      faux.setResponses([fauxAssistantMessage(fauxToolCall(name, { path: file }), { stopReason: "toolUse" }), fauxAssistantMessage("Done")])
      const finished = until((view) => view.id === id && view.status === "idle")
      tasks.start(id, `Check ${file}`)
      return (await finished).entries.find((entry) => entry.role === "tool")
    }

    assert.match((await runTool(task.id, "read"))?.text ?? "", /pasted file contents/)
    assert.equal((await runTool(other.id, "read"))?.status, "error")
    assert.equal((await runTool(task.id, "delete"))?.status, "error")
    await tasks.delete(task.id)
    await assert.rejects(readFile(file), { code: "ENOENT" })
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a background task can finish and restore while another task is running", async () => {
  const { root, faux, tasks, open, until, createTask } = await fixture()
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
    const first = await createTask()
    const second = await createTask()
    const submitted = tasks.start(first.id, "First question")
    assert.deepEqual(submitted.entries.map((entry) => entry.role), ["user", "assistant-status"])
    await firstStarted.promise
    assert.deepEqual(tasks.get(first.id).entries.map((entry) => entry.role), ["user", "assistant-status"])
    const secondFinished = until((task) => task.id === second.id && task.status === "idle")
    tasks.start(second.id, "Second question")
    assert.ok((await secondFinished).entries.some((item) => item.role === "assistant" && item.text === "Second answer"))
    assert.equal(tasks.get(first.id).status, "running")
    const firstFinished = until((task) => task.id === first.id && task.status === "idle")
    releaseFirst.resolve()
    assert.deepEqual((await firstFinished).entries.map((item) => item.role), ["user", "assistant"])

    const restored = await open()
    assert.equal(restored.list().length, 2)
    assert.ok(restored.get(second.id).history.entries.some((item) => item.role === "assistant" && item.text === "Second answer"))
  } finally {
    releaseFirst.resolve()
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a session keeps its selected model across turns and restart without losing its history", async () => {
  const { root, faux, tasks, open, until, createTask } = await fixture()
  const selected = { providerId: faux.provider.id, modelId: "vendor/model:free" }
  try {
    faux.setResponses([
      fauxAssistantMessage("First answer"),
      (context, _options, _state, model) => {
        assert.equal(model.id, "vendor/model:free")
        assert.ok(context.messages.some((message) => message.role === "assistant"
          && message.content.some((item) => item.type === "text" && item.text === "First answer")))
        return fauxAssistantMessage("Second answer")
      },
    ])
    const first = await createTask()
    const second = await createTask()
    const firstFinished = until((task) => task.id === first.id && task.status !== "running")
    tasks.start(first.id, "First question")
    await firstFinished

    const chosen = await tasks.setModel(first.id, selected)
    assert.deepEqual(chosen.model, selected)
    assert.equal(tasks.get(second.id).model?.modelId, "fixture-small")
    const secondFinished = until((task) => task.id === first.id && task.status !== "running")
    tasks.start(first.id, "Second question")
    const finished = await secondFinished
    assert.equal(finished.error, null)
    assert.ok(finished.entries.some((item) => item.role === "assistant" && item.text === "Second answer"))

    const reopened = await open()
    assert.deepEqual(reopened.get(first.id).model, selected)
    assert.deepEqual(reopened.get(first.id).history.entries.filter((item) => "text" in item).map((item) => item.text), [
      "First question", "First answer", "Second question", "Second answer",
    ])
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("manual compaction refreshes context usage and preserves the saved transcript", async () => {
  const { root, faux, tasks, open, until, createTask } = await fixture()
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  let restored: Tasks | undefined
  try {
    const task = await createTask()
    const history = SessionManager.create(task.workspace, join(root, "data", "tasks", task.id, "session"))
    for (let turn = 0; turn < 4; turn++) {
      history.appendMessage({ role: "user", content: `Turn ${turn}: ${"context ".repeat(6000)}`, timestamp: turn })
      history.appendMessage(fauxAssistantMessage(`Answer ${turn}`))
    }
    restored = await open()
    const before = restored.get(task.id)
    assert.equal(before.context?.contextWindow, faux.getModel().contextWindow)
    assert.equal(before.context.autoCompaction, true)
    assert.ok(before.context.tokens && before.context.tokens > 20_000)

    faux.setResponses([async () => {
      started.resolve()
      await release.promise
      return fauxAssistantMessage("Summary of the earlier turns")
    }])
    const compacted = restored.compact(task.id)
    await Promise.race([started.promise, compacted.then(() => assert.fail("compaction should be waiting for its summary"))])
    assert.equal(restored.get(task.id).context?.compacting, true)
    assert.throws(() => restored!.start(task.id, "Wait for the summary"), /还在运行/)
    await assert.rejects(restored.setModel(task.id, task.model!), /运行期间/)
    release.resolve()
    await compacted

    const after = restored.get(task.id)
    assert.equal(after.status, "idle")
    assert.equal(after.context?.compacting, false)
    assert.ok(after.context.tokens && after.context.tokens < before.context.tokens)
    assert.deepEqual(after.history, before.history)
    const reloaded = await open()
    try {
      assert.equal(reloaded.get(task.id).context?.tokens, after.context.tokens)
      assert.deepEqual(reloaded.get(task.id).history, before.history)
    } finally {
      await reloaded.close()
    }

    faux.setResponses([fauxAssistantMessage("", { stopReason: "error", errorMessage: "Fixture rejected the request" })])
    const failed = until((item) => item.id === task.id && item.status === "error")
    restored.start(task.id, "A new prompt that was saved before the request failed")
    assert.ok(((await failed).context?.tokens ?? 0) > after.context.tokens)

    const empty = await restored.create(task.workspace)
    await assert.rejects(restored.compact(empty.id), /没有可压缩/)
    assert.equal(restored.get(empty.id).status, "idle")
  } finally {
    release.resolve()
    await restored?.close()
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("pages complete turns and publishes only the current turn", async () => {
  const { root, faux, tasks, open, until, createTask } = await fixture()
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  try {
    const questions = Array.from({ length: 22 }, (_, index) => `Question ${index + 1}`)
    faux.setResponses([
      ...questions.map((_, index) => fauxAssistantMessage(`Answer ${index + 1}`)),
      async () => {
        started.resolve()
        await release.promise
        return fauxAssistantMessage("Newest answer")
      },
    ])
    const task = await createTask()
    for (const question of questions) {
      const finished = until((item) => item.id === task.id && item.status === "idle")
      tasks.start(task.id, question)
      await finished
    }

    const submitted = tasks.start(task.id, "Newest question")
    assert.deepEqual(submitted.entries.map((entry) => entry.role), ["user", "assistant-status"])
    await started.promise
    const current = tasks.get(task.id)
    const text = (entries: TaskUpdate["entries"]) => entries.flatMap((entry) => "text" in entry ? [entry.text] : [])
    assert.equal(text(current.entries)[0], "Newest question")
    assert.equal(current.history.entries.length, 40)
    assert.equal(text(current.history.entries)[0], "Question 3")
    assert.ok(current.history.before)
    const older = tasks.getHistory(task.id, current.history.before)
    assert.deepEqual(text(older.entries), ["Question 1", "Answer 1", "Question 2", "Answer 2"])
    assert.equal(older.before, null)
    assert.throws(() => tasks.getHistory(task.id, "invalid"), /历史/)

    const next = until((item) => item.id === task.id && item.status === "idle")
    release.resolve()
    assert.deepEqual(text((await next).entries), ["Newest question", "Newest answer"])
    const restored = await open()
    assert.deepEqual(restored.getHistory(task.id, current.history.before), older)
    assert.deepEqual(text(restored.get(task.id).history.entries).slice(-2), ["Newest question", "Newest answer"])
  } finally {
    release.resolve()
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a turn saves the net diff from multiple approved writes in its conversation history", async () => {
  const { root, workspace, faux, tasks, open, until, createTask } = await fixture()
  try {
    await writeFile(join(workspace, "example.txt"), "original\n")
    const git = (...args: string[]) => execFileSync("git", args, { cwd: workspace })
    git("init", "-qb", "main")
    git("add", "example.txt")
    git("config", "user.name", "Fixture")
    git("config", "user.email", "fixture@example.invalid")
    git("config", "commit.gpgsign", "false")
    git("commit", "-qm", "Base")
    faux.setResponses([
      fauxAssistantMessage(fauxToolCall("write", { path: "example.txt", content: "intermediate\n" }), { stopReason: "toolUse" }),
      fauxAssistantMessage(fauxToolCall("edit", {
        path: "example.txt", edits: [{ oldText: "intermediate", newText: "final" }],
      }), { stopReason: "toolUse" }),
      fauxAssistantMessage("Done"),
    ])
    const task = await createTask()
    const waitingForWrite = until((item) => item.id === task.id && item.status === "waiting")
    tasks.start(task.id, "Update the file twice")
    const { approval } = await waitingForWrite
    assert.ok(approval)
    const waitingForEdit = until((item) => item.id === task.id && item.approval !== null && item.approval.id !== approval.id)
    tasks.reply(task.id, approval.id, true)
    const second = await waitingForEdit
    assert.ok(second.approval)
    assert.equal(second.entries.some((entry) => entry.role === "changes"), false)
    const finished = until((item) => item.id === task.id && item.status === "idle")
    tasks.reply(task.id, second.approval.id, true)
    const summary = (await finished).entries.at(-1)
    assert.ok(summary?.role === "changes")
    assert.deepEqual(summary.files.map(({ id: _id, ...file }) => file), [
      { path: "example.txt", kind: "modified", additions: 1, deletions: 1 },
    ])
    const reopened = await open()
    assert.deepEqual(reopened.get(task.id).history.entries.at(-1), summary)
    assert.equal(applyPatch("original\n", reopened.getChangeDiff(task.id, summary.id, summary.files[0].id)), "final\n")
    await reopened.close()
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("deleting the last session removes its history and keeps its workspace registered", async () => {
  const { root, workspace, faux, tasks, open, until, createTask } = await fixture()
  try {
    const task = await createTask()
    const projectFile = join(workspace, "project.txt")
    await writeFile(projectFile, "Keep this file")
    faux.setResponses([fauxAssistantMessage("Saved answer")])
    const finished = until((view) => view.id === task.id && view.status === "idle")
    tasks.start(task.id, "Saved question")
    assert.ok((await finished).entries.some((entry) => entry.role === "assistant" && entry.text === "Saved answer"))

    const storage = join(root, "data")
    await rm(join(storage, "workspaces"), { recursive: true })
    const restored = await open()
    assert.equal(restored.get(task.id).title, "Saved question")
    await restored.delete(task.id)
    await restored.delete(task.id)

    assert.deepEqual(restored.list(), [])
    assert.deepEqual(await readdir(join(storage, "tasks")), [])
    assert.equal(await readFile(projectFile, "utf8"), "Keep this file")
    const reopened = await open()
    assert.deepEqual(reopened.list(), [])
    assert.deepEqual(reopened.listWorkspaces(), [{ path: task.workspace, name: "workspace" }])
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("an instruction typed during a turn is queued and delivered", async () => {
  const { root, faux, tasks, until, createTask } = await fixture()
  const release = Promise.withResolvers<void>()
  try {
    // One response per model call: the initial turn, the steered step, and the follow-up.
    faux.setResponses([
      async () => {
        await release.promise
        return fauxAssistantMessage("Done")
      },
      fauxAssistantMessage("Steered"),
      fauxAssistantMessage("Followed up"),
      fauxAssistantMessage("Extra"),
    ])
    const task = await createTask()
    const finished = until((view) => view.id === task.id && view.status === "idle")
    const running = until((view) => view.id === task.id && view.status === "running")
    tasks.start(task.id, "First instruction")
    await running

    const steered = await tasks.steer(task.id, "改用 pnpm")
    assert.deepEqual(steered.queue.steering, ["改用 pnpm"])
    assert.equal(tasks.clearQueue(task.id).queue.steering.length, 0)

    await tasks.steer(task.id, "也要跑测试")
    assert.deepEqual(tasks.get(task.id).queue.steering, ["也要跑测试"])

    // "followUp" waits for the turn to end instead of interrupting it.
    const queuedLater = await tasks.steer(task.id, "结束后再看文档", "followUp")
    assert.deepEqual(queuedLater.queue.followUp, ["结束后再看文档"])
    assert.deepEqual(queuedLater.queue.steering, ["也要跑测试"])

    // One queued instruction can be dropped without disturbing the rest.
    await tasks.steer(task.id, "第二条插话")
    const removed = await tasks.removeQueued(task.id, "steer", "也要跑测试")
    assert.deepEqual(removed.queue.steering, ["第二条插话"])
    assert.deepEqual(removed.queue.followUp, ["结束后再看文档"])
    release.resolve()
    const done = await finished
    assert.deepEqual(done.queue, { steering: [], followUp: [] })

    await assert.rejects(tasks.steer(task.id, "太晚了"), /没有运行中的任务/)
  } finally {
    release.resolve()
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("cancelling a task waiting for approval leaves the workspace intact", async () => {
  const { root, workspace, faux, tasks, until, createTask } = await fixture()
  try {
    faux.setResponses([fauxAssistantMessage(fauxToolCall("write", {
      path: "new.txt", content: "Proposed change\n",
    }), { stopReason: "toolUse" })])
    const task = await createTask()
    const pending = until((task) => task.status === "waiting")
    tasks.start(task.id, "Add a file")
    const { approval } = await pending
    assert.ok(approval)
    assert.ok(approval.patch.includes("+Proposed change"))
    await assert.rejects(tasks.delete(task.id), /先停止会话/)
    assert.equal(tasks.get(task.id).approval?.id, approval.id)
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

test("reports completed tool calls while a parallel call waits for approval", async () => {
  const { root, workspace, faux, tasks, until, createTask } = await fixture()
  try {
    await writeFile(join(workspace, "existing.txt"), "Read finished")
    faux.setResponses([fauxAssistantMessage([
      fauxToolCall("write", { path: "pending.txt", content: "Proposed change" }),
      fauxToolCall("read", { path: "existing.txt" }),
    ], { stopReason: "toolUse" })])
    const task = await createTask()
    const updated = until((view) => view.id === task.id && view.status === "waiting"
      && view.entries.some((item) => item.role === "tool" && item.name === "read" && item.status === "done"))
    tasks.start(task.id, "Read and write in parallel")
    const view = await updated
    assert.ok(view.approval)
    assert.ok(view.entries.some((item) => item.role === "tool" && item.name === "write" && item.status === "running"))
    assert.ok(view.entries.some((item) => item.role === "tool" && item.text.includes("Read finished")))
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a workspace cannot include or enter the application's private storage", async () => {
  const { root, tasks } = await fixture()
  try {
    await assert.rejects(tasks.addWorkspace(root), /应用数据/)
    await assert.rejects(tasks.addWorkspace(join(root, "data", "tasks")), /应用数据/)
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("workspace prompt files cannot supply text from outside the workspace", async () => {
  const { root, workspace, faux, tasks, until, createTask } = await fixture()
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

    const task = await createTask()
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
  const { root, tasks, open, createTask } = await fixture()
  try {
    const healthy = await createTask()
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

test("workspace registrations deduplicate directory aliases and survive restart without sessions", async () => {
  const { root, workspace, tasks, open } = await fixture()
  try {
    const other = join(root, "other")
    const alias = join(root, "alias")
    await mkdir(other)
    await symlink(workspace, alias, "dir")
    const [first, duplicate, second] = await Promise.all([
      tasks.addWorkspace(workspace), tasks.addWorkspace(alias), tasks.addWorkspace(other),
    ])
    assert.deepEqual(duplicate, first)
    assert.deepEqual(first, { name: "workspace", path: await realpath(workspace) })
    assert.equal(tasks.list().length, 0)

    const restored = await open()
    assert.deepEqual(restored.listWorkspaces().map((item) => item.path).sort(), [first.path, second.path].sort())
    assert.equal(restored.list().length, 0)
    const session = await restored.create(second.path)
    assert.equal(session.workspace, second.path)
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("a workspace must be registered before creating a session", async () => {
  const { root, workspace, tasks } = await fixture()
  try {
    await assert.rejects(tasks.create(await realpath(workspace)), /添加工作区/)
    assert.deepEqual(tasks.list(), [])
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})

test("restoring a conversation without a saved model keeps history and requires a selection", async () => {
  const { root, workspace, tasks, open } = await fixture()
  try {
    const id = "06000000-0000-4000-8000-000000000000"
    const directory = join(root, "data", "tasks", id)
    const path = await realpath(workspace)
    const record = JSON.stringify({ workspace: path, createdAt: 1 })
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, "task.json"), record)
    const history = SessionManager.create(path, join(directory, "session"))
    history.appendMessage({ role: "user", content: "Older question", timestamp: 1 })
    history.appendMessage(fauxAssistantMessage("Older answer"))

    const restored = await open()
    assert.deepEqual(restored.listWorkspaces(), [{ name: "workspace", path }])
    assert.equal(restored.get(id).workspace, path)
    assert.equal(restored.get(id).model, null)
    assert.deepEqual(restored.get(id).history.entries.filter((item) => "text" in item).map((item) => item.text), ["Older question", "Older answer"])
    assert.equal((await restored.create(path)).workspace, path)
    assert.equal(await readFile(join(directory, "task.json"), "utf8"), record)
  } finally {
    await tasks.close()
    await rm(root, { recursive: true, force: true })
  }
})
