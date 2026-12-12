import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, stat, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent"
import { applyPatch } from "diff"
import { createFileTools } from "../src/main/file-tools.ts"

async function workspaceFixture(t: TestContext, approve: Parameters<typeof createFileTools>[1]) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "akoder-file-tools-")))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = join(root, "workspace")
  await mkdir(workspace)
  const tools = createFileTools(workspace, approve)
  const execute = (name: string, args: Record<string, unknown>, signal?: AbortSignal) => {
    const tool = tools.find((item) => item.name === name)
    assert.ok(tool, name)
    return tool.execute("tool-test", args, signal, undefined, { cwd: workspace } as ExtensionToolContext)
  }
  return { root, workspace, execute }
}

test("rejecting a new file leaves its parent directory uncreated", async (t) => {
  let preview: { path: string; patch: string } | undefined
  const { workspace, execute } = await workspaceFixture(t, async (change) => {
    preview = change
    return false
  })
  await assert.rejects(execute("write", { path: "nested/note.txt", content: "planned\n" }), /拒绝/)
  assert.equal(preview?.path, "nested/note.txt")
  assert.equal(applyPatch("", preview!.patch), "planned\n")
  assert.deepEqual(await readdir(workspace), [])
})

test("an approved write creates the previewed file and its parents", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async () => {
    assert.deepEqual(await readdir(workspace), [])
    return true
  })
  await execute("write", { path: "nested/note.txt", content: "planned" })
  assert.equal(await readFile(join(workspace, "nested/note.txt"), "utf8"), "planned")
  assert.deepEqual(await readdir(join(workspace, "nested")), ["note.txt"])
})

test("a write preview matches the UTF-8 content written to disk", async (t) => {
  let preview = ""
  const { workspace, execute } = await workspaceFixture(t, async ({ patch }) => {
    preview = patch
    return true
  })
  await execute("write", { path: "note.txt", content: "\uD800\n" })
  assert.equal(applyPatch("", preview), await readFile(join(workspace, "note.txt"), "utf8"))
})

test("an approved edit applies its exact preview and preserves file mode", async (t) => {
  const before = "\uFEFFheader\r\nold\r\nlast\n"
  const after = "\uFEFFheader\r\nnew\r\nlast\n"
  const { workspace, execute } = await workspaceFixture(t, async ({ path, patch }) => {
    assert.equal(path, "example.txt")
    assert.equal(applyPatch(before, patch, { autoConvertLineEndings: false }), after)
    assert.equal(await readFile(join(workspace, path), "utf8"), before)
    return true
  })
  const file = join(workspace, "example.txt")
  await writeFile(file, before, { mode: 0o750 })
  const mode = (await stat(file)).mode
  await execute("edit", { path: "example.txt", edits: [{ oldText: "old", newText: "new" }] })
  assert.equal(await readFile(file, "utf8"), after)
  assert.equal((await stat(file)).mode, mode)
  assert.deepEqual(await readdir(workspace), ["example.txt"])
})

test("delete removes the file after the displayed deletion is approved", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async ({ path, patch }) => {
    assert.equal(path, "old.txt")
    assert.equal(await readFile(join(workspace, path), "utf8"), "old\n")
    assert.equal(applyPatch("old\n", patch), "")
    return true
  })
  await writeFile(join(workspace, "old.txt"), "old\n")
  await execute("delete", { path: "old.txt" })
  assert.deepEqual(await readdir(workspace), [])
})

test("move preserves file mode and rejects an occupied destination", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async ({ patch }) => {
    assert.match(patch, /--- old\.txt\n\+\+\+ nested\/new\.txt/)
    return true
  })
  const source = join(workspace, "old.txt")
  await writeFile(source, "keep\n", { mode: 0o750 })
  await writeFile(join(workspace, "occupied.txt"), "untouched\n")
  const mode = (await stat(source)).mode
  await assert.rejects(execute("move", { path: "old.txt", to: "occupied.txt" }), /已存在/)
  await execute("move", { path: "old.txt", to: "nested/new.txt" })
  await assert.rejects(stat(source), { code: "ENOENT" })
  assert.equal(await readFile(join(workspace, "occupied.txt"), "utf8"), "untouched\n")
  assert.equal(await readFile(join(workspace, "nested/new.txt"), "utf8"), "keep\n")
  assert.equal((await stat(join(workspace, "nested/new.txt"))).mode, mode)
})

test("a change made while approval is pending invalidates the preview", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async () => {
    await writeFile(join(workspace, "example.txt"), "external\n")
    return true
  })
  const file = join(workspace, "example.txt")
  await writeFile(file, "original\n")
  await assert.rejects(execute("edit", {
    path: "example.txt", edits: [{ oldText: "original", newText: "approved" }],
  }), /已变化/)
  assert.equal(await readFile(file, "utf8"), "external\n")
})

test("an approved creation never overwrites a file created while waiting", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async () => {
    await writeFile(join(workspace, "example.txt"), "external\n")
    return true
  })
  await assert.rejects(execute("write", { path: "example.txt", content: "approved\n" }), /已变化/)
  assert.equal(await readFile(join(workspace, "example.txt"), "utf8"), "external\n")
})

test("swapping a parent directory for a symlink while waiting cannot redirect a write", async (t) => {
  const { root, workspace, execute } = await workspaceFixture(t, async () => {
    const parent = join(workspace, "parent")
    await rename(parent, join(workspace, "moved"))
    await symlink(join(root, "outside"), parent, "junction")
    return true
  })
  const outside = join(root, "outside")
  await mkdir(outside)
  await mkdir(join(workspace, "parent"))
  await assert.rejects(execute("write", { path: "parent/nested/example.txt", content: "approved\n" }))
  assert.deepEqual(await readdir(outside), [])
  assert.deepEqual(await readdir(join(workspace, "moved")), [])
})

test("the workspace boundary applies to every file tool and missing parents", async (t) => {
  let approvals = 0
  const { root, workspace, execute } = await workspaceFixture(t, async () => {
    approvals++
    return true
  })
  const outside = join(root, "outside")
  await mkdir(outside)
  await writeFile(join(outside, "secret.txt"), "outside secret\n")
  await symlink(outside, join(workspace, "outside"), "junction")
  await symlink(join(outside, "missing"), join(workspace, "dangling"), "junction")
  await assert.rejects(execute("read", { path: "outside/secret.txt" }))
  await assert.rejects(execute("read", { path: "../outside/secret.txt" }))
  await assert.rejects(execute("edit", { path: "outside/secret.txt", edits: [{ oldText: "secret", newText: "new" }] }))
  await assert.rejects(execute("write", { path: "outside/missing/new.txt", content: "new" }))
  await assert.rejects(execute("write", { path: "dangling/new.txt", content: "new" }))
  await assert.rejects(execute("grep", { path: "outside", pattern: "secret" }))
  await assert.rejects(execute("find", { path: "outside", pattern: "*.txt" }))
  await assert.rejects(execute("ls", { path: "outside" }))
  assert.equal(approvals, 0)
  assert.deepEqual(await readdir(outside), ["secret.txt"])
})

test("grep never searches Git metadata, even with a matching user glob", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async () => false)
  await mkdir(join(workspace, ".git"))
  await mkdir(join(workspace, "nested/.GiT"), { recursive: true })
  await mkdir(join(workspace, "worktree"))
  await writeFile(join(workspace, ".git/config.txt"), "test token in root metadata\n")
  await writeFile(join(workspace, "nested/.GiT/config.txt"), "test token in nested metadata\n")
  await writeFile(join(workspace, "worktree/.git"), "test token in worktree metadata\n")
  await writeFile(join(workspace, "visible.txt"), "test token in source\n")

  for (const glob of [undefined, "*", "*.txt"]) {
    const result = await execute("grep", { pattern: "test token", glob })
    assert.deepEqual(result.content, [{ type: "text", text: "visible.txt:1: test token in source" }])
  }
})

test("find never lists Git metadata, even with a matching user pattern", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async () => false)
  await mkdir(join(workspace, ".git"))
  await mkdir(join(workspace, "nested/.GiT"), { recursive: true })
  await writeFile(join(workspace, ".git/root.txt"), "metadata\n")
  await writeFile(join(workspace, "nested/.GiT/nested.txt"), "metadata\n")
  await writeFile(join(workspace, "visible.txt"), "source\n")

  const result = await execute("find", { pattern: "*.txt" })
  assert.deepEqual(result.content, [{ type: "text", text: "visible.txt" }])
  assert.doesNotMatch(JSON.stringify(await execute("find", { pattern: "*" })), /\.git\b/i)
})

test("recursive searches reject ignore-file aliases to Git metadata", async (t) => {
  const { workspace, execute } = await workspaceFixture(t, async () => false)
  await mkdir(join(workspace, ".git"))
  await mkdir(join(workspace, ".hidden"))
  const config = join(workspace, ".git/config")
  await writeFile(config, "visible.txt\n")
  await symlink(config, join(workspace, ".hidden/.ignore"), "file")
  await writeFile(join(workspace, ".hidden/visible.txt"), "test token\n")

  await assert.rejects(execute("grep", { pattern: "test token" }), /Git 元数据/)
  await assert.rejects(execute("find", { pattern: "*.txt" }), /Git 元数据/)
})

test("canceling an in-flight approval leaves the target untouched", async (t) => {
  const controller = new AbortController()
  const { workspace, execute } = await workspaceFixture(t, async (_change, signal) => {
    assert.equal(signal, controller.signal)
    controller.abort()
    return true
  })
  await assert.rejects(execute("write", { path: "example.txt", content: "approved\n" }, controller.signal))
  assert.deepEqual(await readdir(workspace), [])
})

test("the read tool opens a shared skill outside the workspace but nothing else", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "akoder-skills-")))
  t.after(() => rm(root, { recursive: true, force: true }))
  const workspace = join(root, "workspace")
  const skills = join(root, "agents", "skills", "demo")
  await mkdir(workspace)
  await mkdir(skills, { recursive: true })
  await writeFile(join(skills, "SKILL.md"), "---\nname: demo\n---\nuse me\n")
  await writeFile(join(root, "secret.txt"), "private\n")

  const tools = createFileTools(workspace, async () => false, undefined, undefined, [join(root, "agents", "skills")])
  const read = tools.find((tool) => tool.name === "read")
  assert.ok(read)
  const run = (path: string) => read.execute("tool-test", { path }, undefined, undefined, { cwd: workspace } as ExtensionToolContext)

  const skill = await run(join(skills, "SKILL.md"))
  assert.ok(!skill.isError, JSON.stringify(skill.content))
  assert.match(JSON.stringify(skill.content), /use me/)
  await assert.rejects(run(join(root, "secret.txt")), /只能访问工作区内的文件/)
})
