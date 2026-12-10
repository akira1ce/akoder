import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { delimiter, dirname, isAbsolute, join, relative, sep } from "node:path"
import {
  createBashToolDefinition,
  createLocalBashOperations,
  DEFAULT_MAX_BYTES,
  DEFAULT_MAX_LINES,
  defineTool,
  type BashOperations,
  type ToolDefinition,
} from "@earendil-works/pi-coding-agent"
import { Type } from "typebox"

const sandbox = "/usr/bin/sandbox-exec"
const bash = "/bin/bash"
const systemBins = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]
const brewPrefixes = ["/opt/homebrew", "/usr/local"]
const developerPaths = ["/Library/Developer/CommandLineTools", "/Applications/Xcode.app/Contents/Developer"]
const systemReadPaths = [...systemBins, "/System/Library", "/usr/lib", "/usr/share"]
const brewReadPaths = brewPrefixes.flatMap((prefix) => ["bin", "Cellar", "opt", "lib", "share"].map((dir) => join(prefix, dir)))
const maxTimeout = 120
const outputLimit = Buffer.from("\n[命令输出已截断]\n")
const gitQueries = {
  status: ["status", "--short", "--branch", "--ignore-submodules=all"],
  diff: ["diff", "--no-ext-diff", "--no-textconv", "--ignore-submodules=all", "--"],
  log: ["log", "--no-show-signature", "-n", "20", "--oneline"],
}

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

function nodeBin() {
  const versions = [
    join(homedir(), ".local/share/fnm/node-versions"),
    join(homedir(), "Library/Application Support/fnm/node-versions"),
    join(homedir(), ".nvm/versions/node"),
  ]
  for (const path of [dirname(process.execPath), ...(process.env.PATH ?? "").split(delimiter)]) {
    if (!isAbsolute(path)) continue
    try {
      const node = realpathSync(join(path, "node"))
      if (versions.some((root) => /^v\d+\.\d+\.\d+\/(?:installation\/)?bin\/node$/.test(relative(root, node)))) {
        return dirname(node)
      }
    } catch {
      // PATH can contain directories without Node installed.
    }
  }
}

function gitBinary() {
  const paths = [...developerPaths.map((path) => join(path, "usr/bin/git")), ...brewPrefixes.map((path) => join(path, "bin/git"))]
  for (const path of paths) {
    try {
      const git = realpathSync(path)
      if (git === path || brewPrefixes.some((prefix) => git.startsWith(join(prefix, "Cellar/git") + sep))) return git
    } catch {
      // /usr/bin/git is an Xcode shim and needs to start another executable.
    }
  }
}

function sandboxedOperations(workspace: string, git?: string): BashOperations {
  const local = createLocalBashOperations({ shellPath: bash })
  return {
    async exec(command, _cwd, { onData, signal, timeout }) {
      signal?.throwIfAborted()
      if (git && !Object.hasOwn(gitQueries, command)) throw new Error("不支持的 Git 查询。")
      if (await realpath(workspace) !== workspace) throw new Error("工作目录的位置已变化。")
      const temporary = await mkdtemp(join(tmpdir(), "akoder-command-"))
      try {
        const scratch = await realpath(temporary)
        const node = git ? undefined : nodeBin()
        const nodeReadPaths = node ? [node, join(dirname(node), "lib/node_modules")] : []
        const readable = [workspace, scratch, ...systemReadPaths, ...developerPaths, ...brewReadPaths, ...nodeReadPaths]
        const scopes = readable.map((path) => "(subpath " + JSON.stringify(path) + ")").join(" ")
        const policy = [
          "(version 1)",
          "(deny default)",
          "(allow sysctl-read file-read-metadata)",
          "(allow signal (target same-sandbox))",
          git ? `(allow process-exec (literal ${JSON.stringify(git)}))` : `(allow process-fork)\n(allow process-exec ${scopes})`,
          `(allow file-read* ${scopes} (literal "/dev/null" "/dev/random" "/dev/urandom"))`,
          '(allow file-write* (subpath ' + JSON.stringify(scratch) + ') (literal "/dev/null"))',
          "(deny file-link file-clone)",
          ...(git ? [] : ['(deny file-read* (regex #"/[.][gG][iI][tT](/|$)"))']),
        ].join("\n")
        // Git repository filters cannot run in a profile that only permits the Git executable.
        const args = git
          ? [git, "--no-pager", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...gitQueries[command as keyof typeof gitQueries]]
          : [bash, "--noprofile", "--norc", "-c", command]
        const invocation = [sandbox, "-p", policy, ...args].map(quote).join(" ")
        const decoder = new TextDecoder()
        let bytes = DEFAULT_MAX_BYTES - outputLimit.length
        let lines = DEFAULT_MAX_LINES - 2
        let truncated = false
        function append(text: string) {
          if (truncated) return
          const buffer = Buffer.from(text)
          let end = Math.min(bytes, buffer.length)
          for (let index = buffer.indexOf(10); index !== -1 && index < end; index = buffer.indexOf(10, index + 1)) {
            if (lines === 0) {
              end = index
              break
            }
            lines--
          }
          if (end < buffer.length) {
            while (end > 0 && (buffer[end] & 0xc0) === 0x80) end--
            truncated = true
          }
          if (end > 0) onData(buffer.subarray(0, end))
          bytes -= end
          if (truncated) onData(outputLimit)
        }
        try {
          return await local.exec("exec " + invocation, workspace, {
            onData: (chunk) => { if (!truncated) append(decoder.decode(chunk, { stream: true })) },
            signal,
            timeout: Math.min(timeout ?? maxTimeout, maxTimeout),
            env: {
              PATH: [...(node ? [node] : []), ...systemBins, ...brewPrefixes.map((path) => join(path, "bin"))].join(delimiter),
              HOME: scratch,
              TMPDIR: scratch,
              XDG_CACHE_HOME: scratch,
              npm_config_cache: join(scratch, "npm"),
              GIT_CONFIG_NOSYSTEM: "1",
              GIT_CONFIG_GLOBAL: "/dev/null",
              GIT_OPTIONAL_LOCKS: "0",
              GIT_TERMINAL_PROMPT: "0",
              GIT_CEILING_DIRECTORIES: dirname(workspace),
            },
          })
        } finally {
          append(decoder.decode())
        }
      } finally {
        await rm(temporary, { recursive: true, force: true })
      }
    },
  }
}

export function createCommandTools(workspace: string): ToolDefinition[] {
  if (process.platform !== "darwin" || !existsSync(sandbox)) return []
  const shell = createBashToolDefinition(workspace, {
    operations: sandboxedOperations(workspace), exposeSessionEnvironment: false,
  })
  const gitPath = gitBinary()
  const git = gitPath && createBashToolDefinition(workspace, {
    operations: sandboxedOperations(workspace, gitPath), exposeSessionEnvironment: false,
  })
  return [
    defineTool({
      ...shell,
      description: `Run a command for up to ${maxTimeout} seconds with read-only access to the project, no network, and a writable temporary directory in TMPDIR. Configure generated output to use TMPDIR.`,
      promptGuidelines: ["Use bash to run checks, tests, or builds in the read-only workspace. Write generated output to TMPDIR."],
    }),
    defineTool({
      name: "git",
      label: "Git 查询",
      description: "Read Git status, the unstaged working tree diff, or recent history in this workspace.",
      parameters: Type.Object({ operation: Type.Union([Type.Literal("status"), Type.Literal("diff"), Type.Literal("log")]) }),
      async execute(id, { operation }, signal, onUpdate, ctx) {
        if (!git) throw new Error("未找到可用于隔离执行的 Git。")
        return git.execute(id, { command: operation }, signal, onUpdate, ctx)
      },
    }),
  ]
}
