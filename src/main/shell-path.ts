import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { delimiter, join } from "node:path"

/**
 * Apps launched from Finder get `/usr/bin:/bin:/usr/sbin:/sbin`, so a CLI the user installed with
 * nvm, fnm, Homebrew or `npm -g` is not on PATH. MCP servers spawn by command name (`codegraph`, …),
 * so the app asks a login shell once and keeps the result.
 */
function loginShellPath() {
  return new Promise<string | undefined>((resolve) => {
    const shell = process.env.SHELL || "/bin/zsh"
    execFile(shell, ["-ilc", 'printf %s "$PATH"'], { timeout: 5000, encoding: "utf8" }, (error, stdout) => {
      // Login shells print whatever their rc files do; only a real PATH list is used.
      const value = stdout.trim()
      resolve(!error && value.includes("/") && value.includes(delimiter) ? value : undefined)
    })
  })
}

/** Directories people install CLIs into, added when the login shell has nothing to say. */
function fallbackPaths() {
  const home = homedir()
  return [
    join(home, ".local/bin"),
    join(home, ".bun/bin"),
    join(home, ".volta/bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
  ]
}

let hydrating: Promise<void> | undefined

/** Adds the login shell's directories to this process' PATH. Safe to call more than once. */
export function hydratePath() {
  hydrating ??= loginShellPath().then((value) => {
    const paths = [...(value ?? "").split(delimiter).filter(Boolean)]
    for (const path of fallbackPaths()) if (!paths.includes(path) && existsSync(path)) paths.push(path)
    const known = new Set((process.env.PATH ?? "").split(delimiter).filter(Boolean))
    for (const path of paths) known.add(path)
    process.env.PATH = [...known].join(delimiter)
  })
  return hydrating
}
