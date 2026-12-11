import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { promisify } from "node:util"
import { summarizeChanges } from "../src/main/turn-changes.ts"
import { createTurnCommit, prepareTurnCommit } from "../src/main/turn-git.ts"

const exec = promisify(execFile)

async function repository(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "akoder-turn-git-")))
  t.after(() => rm(root, { recursive: true, force: true }))
  const git = async (...args: string[]) => (await exec("git", args, { cwd: root })).stdout.trimEnd()
  await git("init", "-q", "-b", "main")
  await git("config", "user.name", "Akoder Test")
  await git("config", "user.email", "akoder@example.invalid")
  await git("config", "commit.gpgsign", "false")
  await writeFile(join(root, "one.txt"), "original\n")
  await writeFile(join(root, "other.txt"), "saved\n")
  await git("add", "one.txt", "other.txt")
  await git("commit", "-qm", "Initial")
  return { root, git }
}

test("commits only the reviewed files in a repository without a remote and preserves unrelated staging", async (t) => {
  const { root, git } = await repository(t)
  await writeFile(join(root, "other.txt"), "staged separately\n")
  await git("add", "other.txt")
  await rename(join(root, "one.txt"), join(root, "moved.txt"))
  await writeFile(join(root, "new.txt"), "new\n")
  const files = summarizeChanges([
    { before: { path: "one.txt", text: "original\n" }, after: { path: "moved.txt", text: "original\n" } },
    { before: null, after: { path: "new.txt", text: "new\n" } },
  ])
  const preview = await prepareTurnCommit(root, files)
  assert.equal(preview.preview.branch, "main")
  assert.deepEqual(preview.preview.files, ["one.txt → moved.txt", "new.txt"])
  const commit = await createTurnCommit(root, files, preview.preview.revision, "fix(files): move the fixture")
  assert.equal(await git("log", "-1", "--format=%s"), "fix(files): move the fixture")
  assert.equal(await git("diff", "--cached", "--name-only"), "other.txt")
  assert.equal(await git("show", "HEAD:moved.txt"), "original")
  assert.equal(await git("show", "HEAD:new.txt"), "new")
  assert.equal(await git("show", "HEAD:other.txt"), "saved")

  assert.equal(await git("rev-parse", "HEAD"), commit)
})

test("rejects mixed edits to a file and leaves an existing staged version intact", async (t) => {
  const { root, git } = await repository(t)
  const file = join(root, "one.txt")
  await writeFile(file, "someone else's edit\n")
  await git("add", "one.txt")
  await writeFile(file, "someone else's edit\nthis turn\n")
  const originalIndex = await readFile(join(root, ".git", "index"))
  await assert.rejects(prepareTurnCommit(root, summarizeChanges([{
    before: { path: "one.txt", text: "someone else's edit\n" },
    after: { path: "one.txt", text: "someone else's edit\nthis turn\n" },
  }])), /one\.txt/)
  assert.deepEqual(await readFile(join(root, ".git", "index")), originalIndex)
})

test("requires the exact recorded diff when a patch could move to a repeated block", async (t) => {
  const { root, git } = await repository(t)
  const block = Array.from({ length: 20 }, (_, index) => `line ${index}\n`).join("")
  const edited = block.replace("line 10\n", "edited\n")
  const path = join(root, "one.txt")
  await writeFile(path, block)
  await git("add", "one.txt")
  await git("commit", "-qm", "Record the original block")
  await writeFile(path, edited)
  await assert.rejects(prepareTurnCommit(root, summarizeChanges([{
    before: { path: "one.txt", text: block + block },
    after: { path: "one.txt", text: block + edited },
  }])), /one\.txt/)
})
