import { chmodSync, existsSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, isAbsolute, join } from "node:path"
import { spawn, type IPty } from "node-pty"

/**
 * node-pty's spawn-helper must be executable; some installs unpack it 644, which makes
 * posix_spawnp fail with no useful message. Fix the mode before the first spawn.
 */
function ensureSpawnHelper() {
  try {
    const root = dirname(createRequire(import.meta.url).resolve("node-pty/package.json"))
    const helper = join(root, "prebuilds", `darwin-${process.arch}`, "spawn-helper")
    if (existsSync(helper) && (statSync(helper).mode & 0o111) === 0) chmodSync(helper, 0o755)
  } catch {
    // A missing helper or a read-only install keeps the original error from spawn.
  }
}

/** One shell per id, keyed by the id the renderer opened it with. */
const shells = new Map<string, IPty>()

export interface TerminalEvents {
  data(id: string, chunk: string): void
  exit(id: string): void
}

/** `process.env` is `string | undefined`; node-pty wants strings only. */
function childEnv() {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) if (typeof value === "string") env[key] = value
  return { ...env, TERM: "xterm-256color", COLORTERM: "truecolor" }
}

/**
 * The user's own login-ish shell in the workspace: a real user terminal, so no sandbox —
 * the agent's `bash` tool stays read-only, this one does what the user types.
 */
export function openTerminal(id: string, cwd: string, cols: number, rows: number, events: TerminalEvents) {
  if (shells.has(id)) return
  ensureSpawnHelper()
  if (!isAbsolute(cwd) || !statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error("工作目录不存在。")
  const shell = spawn(process.env.SHELL || "/bin/zsh", [], {
    name: "xterm-256color",
    cwd,
    cols,
    rows,
    env: childEnv(),
  })
  shells.set(id, shell)
  shell.onData((chunk) => events.data(id, chunk))
  shell.onExit(() => {
    shells.delete(id)
    events.exit(id)
  })
}

export function writeTerminal(id: string, data: string) {
  shells.get(id)?.write(data)
}

export function resizeTerminal(id: string, cols: number, rows: number) {
  shells.get(id)?.resize(cols, rows)
}

export function closeTerminal(id: string) {
  shells.get(id)?.kill()
}

/** Sessions outlive the window, so quitting has to reap every shell. */
export function closeTerminals() {
  for (const id of [...shells.keys()]) closeTerminal(id)
}
