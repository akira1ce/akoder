import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { Settings } from "../src/main/settings.ts"

test("settings updates see the latest committed configuration and can retry after a write failure", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "akoder-settings-"))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const file = join(directory, "settings.json")
  const settings = await Settings.open(directory)

  await mkdir(file)
  await assert.rejects(settings.update((current) => ({ ...current, failed: true })))
  await rm(file, { recursive: true })

  await Promise.all([
    settings.update((current) => ({ ...current, appearance: { theme: "dark" } })),
    settings.update((current) => ({ ...current, shortcuts: { send: "enter" } })),
  ])
  const expected = { providers: [], appearance: { theme: "dark" }, shortcuts: { send: "enter" } }
  assert.deepEqual(settings.current, expected)
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), expected)
})
