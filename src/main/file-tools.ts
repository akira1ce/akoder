import { isUtf8 } from "node:buffer"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { accessSync, closeSync, constants, fchmodSync, linkSync, lstatSync, mkdirSync, openSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync, type BigIntStats } from "node:fs"
import { access, open, readdir, stat } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, matchesGlob, relative, resolve, sep } from "node:path"
import {
  createEditToolDefinition,
  createFindToolDefinition,
  createGrepToolDefinition,
  createLsToolDefinition,
  createReadToolDefinition,
  createWriteToolDefinition,
  DEFAULT_MAX_BYTES,
  defineTool,
  detectSupportedImageMimeTypeFromFile,
  truncateLine,
  type GrepToolDetails,
  type ToolDefinition,
} from "@earendil-works/pi-coding-agent"
import { Type } from "typebox"
import { formatFileCommit, type FileCommit } from "./turn-changes.ts"

type FileChange = { path: string; patch: string }

type RipgrepText = { text?: string; bytes?: string }

const searchOptions = [
  "--no-config", "--no-follow", "--hidden", "--no-ignore-parent", "--no-ignore-global", "--no-ignore-exclude", "--no-require-git",
]
const gitExclusions = ["--iglob", "!.git", "--iglob", "!**/.git/**"]

async function ripgrepPath(): Promise<string> {
  // Use the pinned Pi SDK's installer so fresh installations still acquire ripgrep on demand.
  const moduleUrl = new URL("./utils/tools-manager.js", import.meta.resolve("@earendil-works/pi-coding-agent"))
  const { ensureTool }: { ensureTool(name: "rg"): Promise<string | null> } = await import(moduleUrl.href)
  const executable = await ensureTool("rg")
  if (!executable) throw new Error("找不到 ripgrep，也无法自动安装。")
  return executable
}

async function* searchRecords(
  executable: string, args: string[], cwd: string, separator: string, signal?: AbortSignal,
) {
  const child = spawn(executable, args, { cwd, signal, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
  const completion = new Promise<number | Error | null>((done) => {
    child.once("close", done)
    child.once("error", done)
  })
  let stderr = ""
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(0, 4096)
  })
  try {
    let pending = ""
    for await (const chunk of child.stdout.setEncoding("utf8")) {
      pending += chunk
      let next = pending.indexOf(separator)
      while (next >= 0) {
        yield pending.slice(0, next)
        pending = pending.slice(next + 1)
        next = pending.indexOf(separator)
      }
    }
    if (pending) yield pending
    const status = await completion
    if (status instanceof Error) throw status
    if (status !== 0 && status !== 1) throw new Error(stderr.trim() || "ripgrep 搜索失败。")
  } finally {
    if (child.exitCode === null && !child.killed) child.kill()
    await completion
  }
}

function rgText(field: RipgrepText | undefined): string {
  return field?.text ?? (field?.bytes ? Buffer.from(field.bytes, "base64").toString("utf8") : "")
}

function isGitMetadata(name: string): boolean {
  return name.toLowerCase() === ".git"
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code
}

function identity(stats: BigIntStats | undefined): string | undefined {
  return stats && `${stats.dev}:${stats.ino}`
}

function revision(stats: BigIntStats | undefined): string | undefined {
  return stats && `${identity(stats)}:${stats.size}:${stats.mtimeNs}:${stats.ctimeNs}`
}

function fileStat(path: string) {
  return lstatSync(path, { bigint: true, throwIfNoEntry: false })
}

function checkPath(scope: string, path: string) {
  const name = relative(scope, path)
  if (name === ".." || name.startsWith(`..${sep}`) || isAbsolute(name)) {
    throw new Error("只能访问工作区内的文件。")
  }
  if (path.split(sep).some(isGitMetadata)) {
    throw new Error("禁止访问 Git 元数据。")
  }
}

function locatePath(scope: string, path: string, allowMissing = false): { path: string; existing: string } {
  checkPath(scope, path)
  let canonical: string
  try {
    canonical = realpathSync.native(path)
  } catch (error) {
    if (!allowMissing || path === scope || !hasCode(error, "ENOENT") || fileStat(path)) throw error
    const parent = locatePath(scope, dirname(path), true)
    return { path: join(parent.path, basename(path)), existing: parent.existing }
  }
  checkPath(scope, canonical)
  return { path: canonical, existing: canonical }
}

function regularFile(scope: string, path: string): string {
  const target = locatePath(scope, path).path
  if (!fileStat(target)?.isFile()) throw new Error("请选择普通文件。")
  return target
}

async function scopedRipgrep(scope: string, path: string, directory: boolean, signal?: AbortSignal): Promise<string> {
  const executable = await ripgrepPath()
  const original = fileStat(path)
  // Ripgrep loads linked ignore files even when it skips links during the search.
  const directories = directory ? [path] : []
  while (directories.length) {
    signal?.throwIfAborted()
    const dir = locatePath(scope, directories.pop()!).path
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (isGitMetadata(entry.name)) continue
      const name = join(dir, entry.name)
      if (entry.isDirectory()) directories.push(name)
      if (!entry.isFile() && /^\.(?:gitignore|ignore|rgignore)$/i.test(entry.name)) regularFile(scope, name)
    }
  }
  signal?.throwIfAborted()
  if (locatePath(scope, path).path !== path || identity(fileStat(path)) !== identity(original)) {
    throw new Error("搜索路径已变化。")
  }
  return executable
}

async function* workspaceFilePaths(workspace: string, directory: string, signal?: AbortSignal) {
  const executable = await scopedRipgrep(workspace, directory, true, signal)
  const flags = [...searchOptions, "--files", "--null", ...gitExclusions, "--", "."]
  for await (const record of searchRecords(executable, flags, directory, "\0", signal)) {
    yield record.replace(/^\.[/\\]/, "")
  }
}

export async function listWorkspaceFiles(workspace: string) {
  const files: string[] = []
  for await (const path of workspaceFilePaths(workspace, workspace)) files.push(path.split(sep).join("/"))
  return files.sort()
}

function covers(scope: string, path: string) {
  const name = relative(scope, path)
  return name !== ".." && !name.startsWith(`..${sep}`) && !isAbsolute(name)
}

export function createFileTools(
  workspace: string,
  approve: (change: FileChange, signal: AbortSignal | undefined) => Promise<boolean>,
  committed?: (change: FileCommit) => void,
  attachments?: string,
  /** Directories the read tool may open besides the workspace, such as shared skills. */
  readOnlyRoots: readonly string[] = [],
): ToolDefinition[] {
  function locate(path: string, allowMissing = false) {
    return locatePath(workspace, path, allowMissing)
  }

  function readScope(path: string) {
    if (attachments && dirname(path) === attachments) return attachments
    return readOnlyRoots.find((root) => covers(root, path)) ?? workspace
  }

  async function openFile(path: string, scope = workspace) {
    const handle = await open(regularFile(scope, path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      if (!(await handle.stat()).isFile()) throw new Error("请选择普通文件。")
      return handle
    } catch (error) {
      await handle.close()
      throw error
    }
  }

  async function readFile(path: string, scope = workspace): Promise<Buffer> {
    const handle = await openFile(path, scope)
    try {
      return await handle.readFile()
    } finally {
      await handle.close()
    }
  }

  async function snapshot(input: string, allowMissing: boolean) {
    const { path, existing } = locate(input, allowMissing)
    const stats = fileStat(path)
    const parent = stats ? dirname(path) : existing
    const parentStats = fileStat(parent)
    if (!parentStats?.isDirectory() || (stats && !stats.isFile())) throw new Error("请选择普通文件。")
    const data = stats ? await readFile(path) : Buffer.alloc(0)
    if (!isUtf8(data) || data.includes(0)) throw new Error("只能修改 UTF-8 文本文件。")
    return { path, stats, parent, parentStats, data }
  }

  function checkVersion(input: string, before: Awaited<ReturnType<typeof snapshot>>) {
    if (locate(input, true).path !== before.path || identity(fileStat(before.parent)) !== identity(before.parentStats)
      || revision(fileStat(before.path)) !== revision(before.stats)) {
      throw new Error("文件或目录已变化，请重新生成预览。")
    }
  }

  function displayPath(path: string) {
    return relative(workspace, path).split(sep).join("/")
  }

  async function confirmChange(path: string, change: FileCommit, signal: AbortSignal | undefined) {
    const patch = formatFileCommit(change)
    signal?.throwIfAborted()
    if (!(await approve({ path, patch }, signal))) throw new Error("用户拒绝了这项修改。")
    signal?.throwIfAborted()
  }

  async function applyChange(
    input: string,
    before: Awaited<ReturnType<typeof snapshot>>,
    content: string,
    signal: AbortSignal | undefined,
  ) {
    const { path, stats, data } = before
    const after = Buffer.from(content)
    if (after.includes(0)) throw new Error("只能修改 UTF-8 文本文件。")
    checkVersion(input, before)
    if (stats && data.equals(after)) return
    const name = displayPath(path)
    const change: FileCommit = {
      before: stats ? { path: name, text: data.toString() } : null,
      after: { path: name, text: after.toString() },
    }
    await confirmChange(name, change, signal)
    checkVersion(input, before)
    if (stats) accessSync(path, constants.W_OK)
    const directory = dirname(path)
    mkdirSync(directory, { recursive: true })
    checkVersion(input, before)
    const temp = join(directory, `.akoder-${randomUUID()}.tmp`)
    const handle = openSync(temp, "wx", stats ? 0o600 : 0o666)
    try {
      try {
        writeFileSync(handle, after)
        if (stats) fchmodSync(handle, Number(stats.mode & 0o7777n))
      } finally {
        closeSync(handle)
      }
      signal?.throwIfAborted()
      checkVersion(input, before)
      if (stats) renameSync(temp, path)
      else linkSync(temp, path)
      committed?.(change)
    } finally {
      rmSync(temp, { force: true })
    }
  }

  const read = createReadToolDefinition(workspace, {
    operations: {
      access: async (path) => access(regularFile(readScope(path), path), constants.R_OK),
      readFile: (path) => readFile(path, readScope(path)),
      detectImageMimeType: async (path) => detectSupportedImageMimeTypeFromFile(regularFile(readScope(path), path)),
      async *createReadStream(path) {
        const handle = await openFile(path, readScope(path))
        try {
          const { size } = await handle.stat()
          yield* handle.createReadStream({ end: size > 0 ? size - 1 : undefined, autoClose: false })
        } finally {
          await handle.close()
        }
      },
    },
  })
  const write = createWriteToolDefinition(workspace)
  const edit = createEditToolDefinition(workspace)
  const grep = createGrepToolDefinition(workspace)
  const find = createFindToolDefinition(workspace)
  const ls = createLsToolDefinition(workspace, {
    operations: {
      exists: (path) => Boolean(fileStat(locate(path).path)),
      stat: (path) => stat(locate(path).path),
      readdir: (path) => readdir(locate(path).path),
    },
  })

  return [
    defineTool({
      ...read,
      ...(attachments && { description: read.description + " Also accepts absolute paths to read-only clipboard attachments in this session." }),
      async execute(id, args, signal, onUpdate, ctx) {
        signal?.throwIfAborted()
        const input = resolve(workspace, args.path || ".")
        const target = locatePath(readScope(input), input, true).path
        return read.execute(id, { ...args, path: "." }, signal, onUpdate, { ...ctx, cwd: target })
      },
    }),
    defineTool({
      ...write,
      execute(id, args, signal, onUpdate, ctx) {
        const tool = createWriteToolDefinition(workspace, {
          operations: {
            // Pi calls mkdir before writeFile. Delay it until the patch is approved.
            mkdir: async () => {},
            writeFile: async (path, content) => applyChange(path, await snapshot(path, true), content, signal),
          },
        })
        return tool.execute(id, args, signal, onUpdate, ctx)
      },
    }),
    defineTool({
      ...edit,
      execute(id, args, signal, onUpdate, ctx) {
        let before: Awaited<ReturnType<typeof snapshot>>
        const tool = createEditToolDefinition(workspace, {
          operations: {
            access: async (path) => access(regularFile(workspace, path), constants.R_OK | constants.W_OK),
            readFile: async (path) => {
              before = await snapshot(path, false)
              return before.data
            },
            writeFile: (path, content) => applyChange(path, before, content, signal),
          },
        })
        return tool.execute(id, args, signal, onUpdate, ctx)
      },
    }),
    defineTool({
      name: "delete",
      label: "删除文件",
      description: "Delete a UTF-8 text file in the workspace after showing its diff for approval.",
      parameters: Type.Object({ path: Type.String({ minLength: 1 }) }),
      async execute(_id, { path }, signal) {
        signal?.throwIfAborted()
        const input = resolve(workspace, path)
        checkPath(workspace, input)
        if (fileStat(input)?.isSymbolicLink()) throw new Error("请选择普通文件。")
        const before = await snapshot(input, false)
        const name = displayPath(before.path)
        const change: FileCommit = { before: { path: name, text: before.data.toString() }, after: null }
        await confirmChange(name, change, signal)
        checkVersion(input, before)
        unlinkSync(before.path)
        committed?.(change)
        return { content: [{ type: "text", text: `已删除 ${name}` }], details: undefined }
      },
    }),
    defineTool({
      name: "move",
      label: "移动文件",
      description: "Move or rename a UTF-8 text file within the workspace after approval. The destination must be new.",
      parameters: Type.Object({ path: Type.String({ minLength: 1 }), to: Type.String({ minLength: 1 }) }),
      async execute(_id, { path, to }, signal) {
        signal?.throwIfAborted()
        const input = resolve(workspace, path)
        const destination = resolve(workspace, to)
        checkPath(workspace, input)
        if (fileStat(input)?.isSymbolicLink()) throw new Error("请选择普通文件。")
        const before = await snapshot(input, false)
        const after = await snapshot(destination, true)
        if (after.stats) throw new Error("目标文件已存在。")
        const sourceName = displayPath(before.path)
        const targetName = displayPath(after.path)
        const text = before.data.toString()
        const change: FileCommit = { before: { path: sourceName, text }, after: { path: targetName, text } }
        await confirmChange(`${sourceName} → ${targetName}`, change, signal)
        checkVersion(input, before)
        checkVersion(destination, after)
        mkdirSync(dirname(after.path), { recursive: true })
        checkVersion(destination, after)
        checkVersion(input, before)
        linkSync(before.path, after.path)
        const source = identity(before.stats)
        try {
          if (identity(fileStat(before.path)) !== source || identity(fileStat(after.path)) !== source) {
            throw new Error("文件已变化，未完成移动。")
          }
          unlinkSync(before.path)
        } catch (cause) {
          if (!source || identity(fileStat(after.path)) !== source) throw cause
          try {
            if (identity(fileStat(before.path)) === source) unlinkSync(after.path)
          } finally {
            if (identity(fileStat(after.path)) === source) {
              committed?.({ before: null, after: change.after })
              throw new Error(`移动未完成，已保留目标文件 ${targetName}。`, { cause })
            }
          }
          throw cause
        }
        committed?.(change)
        return { content: [{ type: "text", text: `已移动 ${sourceName} → ${targetName}` }], details: undefined }
      },
    }),
    defineTool({
      ...grep,
      async execute(_id, args, signal) {
        signal?.throwIfAborted()
        const target = locate(resolve(workspace, args.path || ".")).path
        const stats = fileStat(target)
        const directory = stats?.isDirectory() ?? false
        if (!directory && !stats?.isFile()) throw new Error("请选择普通文件或文件夹。")
        const executable = await scopedRipgrep(workspace, target, directory, signal)
        const context = Math.max(0, Math.min(Math.floor(args.context ?? 0), Number.MAX_SAFE_INTEGER))
        const limit = Math.max(1, Math.min(Math.floor(args.limit ?? 100), Number.MAX_SAFE_INTEGER))
        const flags = [...searchOptions, "--json", "--line-number", "--context", String(context)]
        if (args.ignoreCase) flags.push("--ignore-case")
        if (args.literal) flags.push("--fixed-strings")
        if (args.glob) flags.push("--glob", args.glob.replace(/^(!?)(?:\.\/)+/, "$1"))
        flags.push(...gitExclusions, "--", args.pattern, directory ? "." : target)

        const lines: string[] = []
        const details: GrepToolDetails = {}
        let bytes = 0
        let matches = 0
        let lastMatchPath = ""
        let lastContextLine = 0
        for await (const record of searchRecords(executable, flags, directory ? target : dirname(target), "\n", signal)) {
          const event: { type: string; data: { path?: RipgrepText; lines?: RipgrepText; line_number: number } } = JSON.parse(record)
          if (event.type !== "match" && event.type !== "context") continue
          const path = rgText(event.data.path).replace(/^\.[/\\]/, "").split(sep).join("/")
          const line = event.data.line_number
          const match = event.type === "match"
          if (match && matches === limit) details.matchLimitReached = limit
          if (matches === limit && (path !== lastMatchPath || line > lastContextLine)) {
            details.matchLimitReached = limit
            break
          }
          const countedMatch = match && matches < limit
          if (countedMatch) {
            matches++
            lastMatchPath = path
            lastContextLine = line + context
          }
          const preview = truncateLine(rgText(event.data.lines).replace(/\r?\n$/, ""))
          if (preview.wasTruncated) details.linesTruncated = true
          const separator = countedMatch ? ":" : "-"
          const row = `${directory ? path : basename(target)}${separator}${line}${separator} ${preview.text}`
          bytes += Buffer.byteLength(row) + 1
          if (bytes > DEFAULT_MAX_BYTES) {
            lines.push("\n[已达到搜索输出上限。]")
            break
          }
          lines.push(row)
        }
        if (details.matchLimitReached) lines.push(`\n[已达到 ${limit} 条匹配上限。]`)
        return {
          content: [{ type: "text" as const, text: lines.join("\n") || "No matches found" }],
          details: Object.keys(details).length ? details : undefined,
        }
      },
    }),
    defineTool({
      ...find,
      async execute(id, args, signal, onUpdate, ctx) {
        signal?.throwIfAborted()
        const target = locate(resolve(workspace, args.path || ".")).path
        const tool = createFindToolDefinition(workspace, {
          operations: {
            exists: (dir) => fileStat(dir)?.isDirectory() ?? false,
            async glob(pattern, dir, { limit }) {
              const normalized = (sep === "\\" ? pattern.replaceAll("\\", "/") : pattern).replace(/^(?:\.\/)+/, "")
              const ignoreCase = normalized === normalized.toLowerCase()
              const paths: string[] = []
              for await (const path of workspaceFilePaths(workspace, dir, signal)) {
                const subject = isAbsolute(normalized) ? resolve(dir, path) : normalized.includes("/") ? path : basename(path)
                if (!matchesGlob(ignoreCase ? subject.toLowerCase() : subject, normalized)) continue
                paths.push(path)
                if (paths.length >= limit) break
              }
              return paths
            },
          },
        })
        return tool.execute(id, { ...args, path: "." }, signal, onUpdate, { ...ctx, cwd: target })
      },
    }),
    defineTool(ls),
  ]
}
