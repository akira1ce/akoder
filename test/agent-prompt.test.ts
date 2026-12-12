import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { agentPromptFile, readAgentPrompt, saveAgentPrompt } from "../src/main/agent-prompt.ts"
import { Settings } from "../src/main/settings.ts"

async function storage(t: { after(fn: () => Promise<void>): void }) {
  const directory = await mkdtemp(join(tmpdir(), "akoder-agent-"))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}

test("saves the body as AGENTS.md and the labels next to the other settings", async (t) => {
  const directory = await storage(t)
  const settings = await Settings.open(directory)
  assert.deepEqual(await readAgentPrompt(directory, settings), {
    name: "", description: "", content: "", path: agentPromptFile(directory),
  })

  const saved = await saveAgentPrompt(directory, settings, {
    name: "  默认 Agent  ", description: "所有会话的通用指令", content: "回答一律使用中文。\n",
  })
  assert.equal(saved.name, "默认 Agent")
  assert.equal(saved.content, "回答一律使用中文。\n")
  assert.equal(await readFile(agentPromptFile(directory), "utf8"), "回答一律使用中文。\n")

  const file = JSON.parse(await readFile(join(directory, "settings.json"), "utf8"))
  assert.deepEqual(file.agent, { name: "默认 Agent", description: "所有会话的通用指令" })
  assert.ok(!JSON.stringify(file).includes("回答一律使用中文"), "the body stays in the markdown file")

  // An external edit is picked up on the next read.
  const reopened = await Settings.open(directory)
  assert.equal((await readAgentPrompt(directory, reopened)).name, "默认 Agent")
})

test("rejects a blank name and enforces the size limits", async (t) => {
  const directory = await storage(t)
  const settings = await Settings.open(directory)
  const base = { name: "Agent", description: "", content: "" }
  await assert.rejects(saveAgentPrompt(directory, settings, { ...base, name: "   " }), /请填写名称/)
  await assert.rejects(saveAgentPrompt(directory, settings, { ...base, name: "x".repeat(81) }), /最多 80/)
  await assert.rejects(saveAgentPrompt(directory, settings, { ...base, description: "x".repeat(201) }), /说明太长/)
})
