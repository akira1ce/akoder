import { spawn } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import type { TaskEvent } from "./tasks.ts"

/**
 * Vibe Island shows an agent in the MacBook notch. Its integration is one shell command per event:
 * a JSON payload on stdin, exit 0, no reply. Nothing here may block or fail a task.
 * Docs: https://vibeisland.app/docs/custom-agents-agent-guide/
 */
const bridge = join(homedir(), ".vibe-island", "bin", "vibe-island-bridge")
const timeout = 2000

/** `akoder` fits `[a-z][a-z0-9_-]{0,63}` and is not one of Vibe Island's built-in agent names. */
export const source = "akoder"

/** The bridge's wire format: one Claude-Code-shaped JSON object per life cycle moment. */
export function toVibeIslandEvent(task: { id: string; workspace: string }, event: TaskEvent) {
  const session = { session_id: task.id, cwd: task.workspace }
  if (event.kind === "started") return { hook_event_name: "SessionStart", ...session }
  if (event.kind === "prompt") return { hook_event_name: "UserPromptSubmit", ...session, prompt: event.text }
  if (event.kind === "tool") {
    return {
      hook_event_name: event.phase === "start" ? "PreToolUse" : "PostToolUse", ...session, tool_name: event.name,
    }
  }
  if (event.kind === "approval") {
    return {
      hook_event_name: "Notification", ...session, notification_type: "permission_prompt",
      tool_name: "file", tool_input: { path: event.detail },
    }
  }
  if (event.kind === "closed") return { hook_event_name: "SessionEnd", ...session }
  // Vibe Island shortens long text; omitting it keeps the card at "finished" with no preview.
  return {
    hook_event_name: event.ok ? "Stop" : "StopFailure", ...session,
    ...(event.message && { last_assistant_message: event.message }),
  }
}

export function vibeIslandAvailable() {
  return existsSync(bridge)
}

/**
 * The optional manifest that gives the card its name and sends a click back to the exact session.
 * Written once, and never over an existing file: it is the user's to edit.
 */
export const manifest = {
  displayName: "Akoder",
  bundleIdentifier: "com.akoder.app",
  jumpRule: { method: "urlScheme", template: "akoder://task/{raw_session_id}" },
}

export function ensureVibeIslandManifest() {
  if (!vibeIslandAvailable()) return
  const file = join(homedir(), ".vibe-island", "integrations", `${source}.json`)
  if (existsSync(file)) return
  try {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n")
  } catch {
    // A missing manifest only costs the display name and the jump rule.
  }
}

let queue: Promise<void> = Promise.resolve()

export function notifyVibeIsland(payload: Record<string, unknown>) {
  if (!vibeIslandAvailable()) return
  const json = JSON.stringify(payload)
  queue = queue.then(() => new Promise<void>((resolve) => {
    try {
      const child = spawn(bridge, ["--source", source], { stdio: ["pipe", "ignore", "ignore"] })
      const timer = setTimeout(() => child.kill(), timeout)
      const done = () => {
        clearTimeout(timer)
        resolve()
      }
      child.once("error", done)
      child.once("exit", done)
      // A closed bridge must not surface as an unhandled stream error.
      child.stdin.on("error", () => {})
      child.stdin.end(json)
    } catch {
      resolve()
    }
  }))
}
