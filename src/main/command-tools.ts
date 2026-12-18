import { existsSync, realpathSync } from "node:fs"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { delimiter, dirname, isAbsolute, join, relative } from "node:path"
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
import { gitBinary } from "./git-binary.ts"

const sandbox = "/usr/bin/sandbox-exec"
const bash = "/bin/bash"
const systemBins = ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]
const brewPrefixes = ["/opt/homebrew", "/usr/local"]
const maxTimeout = 120
/** Approved commands really run, so a slow asset import or install gets longer than a sandboxed check. */
const maxWritableTimeout = 600
const outputLimit = Buffer.from("\n[命令输出已截断]\n")

/** Credential stores a generated command has no business reading. */
const secretPaths = [
  ".ssh", ".aws", ".gnupg", ".netrc", ".docker/config.json", ".codex", ".pi", "Library/Keychains",
].map((path) => join(homedir(), path))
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

function scopesOf(paths: readonly string[]) {
  return paths.map((path) => "(subpath " + JSON.stringify(path) + ")").join(" ")
}

/**
 * Commands read everywhere except credential stores, write only to a throwaway directory, and
 * get no network. An allowlist of readable paths cannot work here: macOS aborts a `(deny default)`
 * process that cannot read its own root directory, and each release adds paths the loader needs.
 */
/** A sandbox denial reads like a broken command; say what it means and what to do instead. */
function explainReadOnlyDenial<T extends { content: readonly unknown[]; isError?: boolean }>(result: T): T {
  if (!result.isError) return result
  const text = result.content
    .map((block) => (block as { type?: string; text?: string }).type === "text" ? (block as { text?: string }).text ?? "" : "")
    .join("\n")
  if (!/Operation not permitted/.test(text)) return result
  const hint = "\n\n[工作区对命令是只读的：写文件请用 write/edit/delete/move 工具，提交请让用户自己在编辑器或终端里做。]"
  return {
    ...result,
    content: [...result.content, { type: "text", text: hint }],
  }
}

export function sandboxPolicy(scratch: string) {
  return [
    "(version 1)",
    "(deny default)",
    "(allow sysctl-read file-read-metadata)",
    "(allow process-exec)",
    "(allow process-fork)",
    "(allow signal (target same-sandbox))",
    "(allow process-info* (target same-sandbox))",
    "(allow file-read*)",
    `(deny file-read* ${scopesOf(secretPaths)})`,
    `(allow file-write* (subpath ${JSON.stringify(scratch)}) (literal "/dev/null"))`,
    '(allow file-read* file-write* (literal "/dev/null") (literal "/dev/zero") (literal "/dev/tty"))',
    '(allow file-ioctl (literal "/dev/tty"))',
    "(allow pseudo-tty)",
    '(allow file-read* file-write* (regex #"^/dev/ttys[0-9]+$") (literal "/dev/ptmx"))',
    "(deny file-link file-clone)",
  ].join("\n")
}

interface SandboxOptions {
  /** Resolved Git binary; it goes first on PATH so `git` is not the Xcode shim. */
  gitPath?: string
  /** Restrict `command` to the supported Git queries and run Git directly instead of a shell. */
  gitQuery?: boolean
}

function sandboxedOperations(workspace: string, { gitPath, gitQuery }: SandboxOptions = {}): BashOperations {
  const local = createLocalBashOperations({ shellPath: bash })
  return {
    async exec(command, _cwd, { onData, signal, timeout }) {
      signal?.throwIfAborted()
      if (gitQuery && !Object.hasOwn(gitQueries, command)) throw new Error("不支持的 Git 查询。")
      if (gitQuery && !gitPath) throw new Error("未找到可用于隔离执行的 Git。")
      if (await realpath(workspace) !== workspace) throw new Error("工作目录的位置已变化。")
      const temporary = await mkdtemp(join(tmpdir(), "akoder-command-"))
      try {
        const scratch = await realpath(temporary)
        const policy = sandboxPolicy(scratch)
        const node = nodeBin()
        const args = gitQuery
          ? [gitPath!, "--no-pager", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", ...gitQueries[command as keyof typeof gitQueries]]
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
              PATH: [
                ...(node ? [node] : []),
                ...(gitPath ? [dirname(gitPath)] : []),
                ...systemBins,
                ...brewPrefixes.map((path) => join(path, "bin")),
              ].join(delimiter),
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

type CommandApproval = (command: string, signal: AbortSignal | undefined) => Promise<boolean>

export function createCommandTools(workspace: string, approve: CommandApproval): ToolDefinition[] {
  if (process.platform !== "darwin" || !existsSync(sandbox)) return []
  const gitPath = gitBinary()
  const shell = createBashToolDefinition(workspace, {
    operations: sandboxedOperations(workspace, { gitPath }), exposeSessionEnvironment: false,
  })
  // Writable runs use the user's real environment (HOME, PATH, network) outside the sandbox.
  const writable = createBashToolDefinition(workspace, {
    operations: createLocalBashOperations({ shellPath: bash }), exposeSessionEnvironment: false,
  })
  const git = gitPath && createBashToolDefinition(workspace, {
    operations: sandboxedOperations(workspace, { gitPath, gitQuery: true }), exposeSessionEnvironment: false,
  })
  return [
    defineTool({
      ...shell,
      description: `Run a command for up to ${maxTimeout} seconds. By default it has read-only access to the project, no network, and a writable temporary directory in TMPDIR; the workspace cannot be changed that way. When a command must write to the workspace or use the network (generating assets, copying binaries, installs, builds, commits), pass writable: true: it then waits for the user to approve running it outside the sandbox in their real shell.`,
      promptGuidelines: [
        "Use bash to run checks, tests, or builds in the read-only workspace. Write generated output to TMPDIR.",
        "When a command has to write files in the workspace or reach the network, call bash with writable: true and tell the user what it will do; they approve before it runs outside the sandbox. Do not use it for Git commands that modify the repository unless the user asked for that commit.",
      ],
      parameters: Type.Object({
        command: Type.String({ description: "Shell command to execute" }),
        timeout: Type.Optional(Type.Number({ description: "Timeout in seconds (optional)" })),
        writable: Type.Optional(Type.Boolean({
          description: "Run outside the sandbox in the user's real shell after approval; needed to write workspace files or use the network",
        })),
      }),
      async execute(id, args, signal, onUpdate, context) {
        if (args.writable) {
          if (!(await approve(args.command, signal))) throw new Error("用户拒绝了这条命令。")
          const timeout = Math.min(args.timeout ?? maxWritableTimeout, maxWritableTimeout)
          return writable.execute(id, { command: args.command, timeout }, signal, onUpdate, context)
        }
        const result = await shell.execute(id, { command: args.command, timeout: args.timeout }, signal, onUpdate, context)
        return explainReadOnlyDenial(result)
      },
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
