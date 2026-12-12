import assert from "node:assert/strict"
import { test } from "node:test"
import { source, toVibeIslandEvent } from "../src/main/vibe-island.ts"

const task = { id: "7f4c1a5e-6b0e-4a1f-9c35-2d0c1a4b2e11", workspace: "/Users/example/project" }
const session = { session_id: task.id, cwd: task.workspace }

test("the source name satisfies the bridge's rules and is not a built-in agent", () => {
  assert.match(source, /^[a-z][a-z0-9_-]{0,63}$/)
  assert.ok(source.length <= 12, "long names can send a click to the wrong terminal tab")
  const reserved = ["claude", "codex", "zcode", "gemini", "cursor", "opencode", "pi", "deepseek", "qoder", "kiro"]
  assert.ok(!reserved.includes(source))
})

test("each task event becomes the bridge's Claude-Code-shaped payload", () => {
  assert.deepEqual(toVibeIslandEvent(task, { kind: "started" }), { hook_event_name: "SessionStart", ...session })
  assert.deepEqual(toVibeIslandEvent(task, { kind: "prompt", text: "fix the test" }), {
    hook_event_name: "UserPromptSubmit", ...session, prompt: "fix the test",
  })
  assert.deepEqual(toVibeIslandEvent(task, { kind: "tool", phase: "start", name: "bash" }), {
    hook_event_name: "PreToolUse", ...session, tool_name: "bash",
  })
  assert.deepEqual(toVibeIslandEvent(task, { kind: "tool", phase: "end", name: "bash" }), {
    hook_event_name: "PostToolUse", ...session, tool_name: "bash",
  })
  assert.deepEqual(toVibeIslandEvent(task, { kind: "approval", detail: "src/a.ts" }), {
    hook_event_name: "Notification", ...session, notification_type: "permission_prompt",
    tool_name: "file", tool_input: { path: "src/a.ts" },
  })
  assert.deepEqual(toVibeIslandEvent(task, { kind: "settled", ok: true, message: "Done." }), {
    hook_event_name: "Stop", ...session, last_assistant_message: "Done.",
  })
  assert.deepEqual(toVibeIslandEvent(task, { kind: "settled", ok: false, message: "" }), {
    hook_event_name: "StopFailure", ...session,
  })
  assert.deepEqual(toVibeIslandEvent(task, { kind: "closed" }), { hook_event_name: "SessionEnd", ...session })
})
