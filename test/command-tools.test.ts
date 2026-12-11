import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { test } from "node:test"
import type { ExtensionToolContext } from "@earendil-works/pi-coding-agent"
import { createCommandTools, sandboxPolicy } from "../src/main/command-tools.ts"

test("the sandbox profile reads broadly but never writes outside its scratch directory", () => {
  const profile = sandboxPolicy("/private/tmp/scratch")

  // Reads are open by default; an allowlist of paths aborts the process on macOS releases that
  // load something new, so the only read restriction is the credential deny list.
  assert.match(profile, /^\(allow file-read\*\)$/m)
  const denied = profile.split("\n").find((line) => line.startsWith("(deny file-read*"))
  assert.ok(denied, "the credential deny list is missing")
  for (const secret of [".ssh", ".aws", ".gnupg", ".netrc", ".codex", ".pi", "Library/Keychains"]) {
    assert.match(denied, new RegExp(secret.replace(".", "\\.")))
  }
  assert.match(profile, /\(allow file-write\* \(subpath "\/private\/tmp\/scratch"\) \(literal "\/dev\/null"\)\)/)
  assert.doesNotMatch(profile, /network-/)

  // Everything else stays closed: the default is deny, and no write rule covers the workspace.
  assert.match(profile, /^\(deny default\)$/m)
  assert.doesNotMatch(profile, /\(allow file-write\* \(subpath "\/Users/)
})

test("shell and Git tools use a read-only project sandbox", { skip: process.platform !== "darwin" }, async (t) => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), "akoder-command-test-")))
  t.after(() => rm(workspace, { recursive: true, force: true }))
  const source = join(workspace, "source.txt")
  await writeFile(source, "original")
  const tools = createCommandTools(workspace)
  const run = (name: string, args: Record<string, unknown>) => {
    const tool = tools.find((item) => item.name === name)
    assert.ok(tool)
    return tool.execute("test", args, undefined, undefined, { cwd: workspace } as ExtensionToolContext)
  }

  const blocked = await run("bash", { command: "printf changed > source.txt" })
  assert.equal(blocked.isError, true)
  assert.equal(await readFile(source, "utf8"), "original")
  // A denial has to say what to do instead of looking like a broken command.
  assert.match(JSON.stringify(blocked.content), /工作区对命令是只读的/)
  const result = await run("bash", { command: 'cat source.txt && printf temp > "$TMPDIR/result" && cat "$TMPDIR/result"' })
  await promisify(execFile)("/usr/bin/git", ["init", "-q"], { cwd: workspace })
  const status = await run("git", { operation: "status" })
  if (result.isError && JSON.stringify(result.content).includes("sandbox_apply: Operation not permitted")) {
    assert.equal(status.isError, true)
    assert.match(JSON.stringify(status.content), /sandbox_apply: Operation not permitted/)
    t.diagnostic("The host disallows nested sandbox execution. Bash and Git both fail without running unrestricted.")
    return
  }
  assert.ok(!result.isError, JSON.stringify(result.content))
  assert.match(JSON.stringify(result.content), /originaltemp/)
  assert.ok(!status.isError, JSON.stringify(status.content))
  assert.match(JSON.stringify(status.content), /\?\? source\.txt/)

  const largeOutput = await run("bash", { command: "yes output | head -n 3000" })
  assert.ok(!largeOutput.isError, JSON.stringify(largeOutput.content))
  assert.match(JSON.stringify(largeOutput.content), /命令输出已截断/)
  assert.equal(largeOutput.details, undefined)
})
