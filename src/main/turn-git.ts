import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFile, lstat, mkdir, mkdtemp, open, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { isAbsolute, join, relative, sep } from "node:path"
import { promisify } from "node:util"
import type { TurnCommitPreview } from "../shared/workbench.ts"
import { gitBinary } from "./git-binary.ts"
import { formatFileCommit, type StoredFileChange } from "./turn-changes.ts"

const exec = promisify(execFile)
/** Skip the `/usr/bin/git` stub, which starts another executable and prints DVT noise on stderr. */
const gitExecutable = gitBinary() ?? "git"
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })
const gitEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")))

export interface TurnCommitReceipt {
  commit: string
  revision: string
  destination: string
}

async function git(root: string, args: string[], environment: NodeJS.ProcessEnv = {}) {
  try {
    const { stdout } = await exec(gitExecutable, ["--no-pager", "--literal-pathspecs", "-c", "core.fsmonitor=false", ...args], {
      cwd: root, encoding: "buffer", maxBuffer: 16 * 1024 * 1024, timeout: 90_000,
      env: { ...gitEnvironment, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0", ...environment },
    })
    return decoder.decode(stdout)
  } catch (cause) {
    const error = cause as NodeJS.ErrnoException & { stderr?: Buffer }
    const detail = error.stderr?.toString().trim().replace(/(https?:\/\/)[^\s/@]+@/g, "$1")
    throw new Error(detail || (error.code === "ENOENT" ? "找不到 Git。" : "Git 操作失败。"), { cause })
  }
}

async function ref(root: string, name: string) {
  return (await git(root, ["rev-parse", "--verify", "--quiet", name]).catch((error) => {
    if (error.cause?.code === 1) return ""
    throw error
  })).trim()
}

async function checkGitState(directory: string) {
  for (const name of ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "sequencer"]) {
    const state = await lstat(join(directory, name)).catch((error) => {
      if (error.code !== "ENOENT") throw error
    })
    if (state) {
      throw new Error("请先完成当前的 Git 合并、变基或拣选操作。")
    }
  }
}

async function repository(workspace: string) {
  if (await realpath(workspace) !== workspace) throw new Error("工作目录的位置已变化，请重新选择。")
  const root = await realpath((await git(workspace, ["rev-parse", "--show-toplevel"])).replace(/\n$/, ""))
  const directory = (await git(root, ["rev-parse", "--absolute-git-dir"])).replace(/\n$/, "")
  await checkGitState(directory)
  const branchRef = (await git(root, ["symbolic-ref", "-q", "HEAD"])).trim()
  if (!branchRef.startsWith("refs/heads/")) throw new Error("请先切换到要提交的本地分支。")
  const branch = branchRef.slice("refs/heads/".length)
  const head = await ref(root, "HEAD")
  const base = head || (await git(root, ["hash-object", "-t", "tree", "/dev/null"])).trim()
  const index = (await git(root, ["rev-parse", "--path-format=absolute", "--git-path", "index"])).replace(/\n$/, "")
  const destination = createHash("sha256").update(JSON.stringify([root, branchRef])).digest("hex")
  return { root, directory, branch, branchRef, head, base, index, destination }
}

function commitPreview(repo: Awaited<ReturnType<typeof repository>>, files: readonly StoredFileChange[], revision: string): TurnCommitPreview {
  return {
    revision, branch: repo.branch,
    files: files.map(({ path, fromPath }) => fromPath === undefined ? path : `${fromPath} → ${path}`),
  }
}

function filePath(root: string, workspace: string, path: string) {
  if (path.includes("\0") || path.split("/").some((part) => !part || part === "." || part === ".." || part.toLowerCase() === ".git")) {
    throw new Error("变更包含无效的文件路径。")
  }
  const prefix = relative(root, workspace)
  if (isAbsolute(prefix) || prefix === ".." || prefix.startsWith(`..${sep}`)) throw new Error("工作目录已离开 Git 仓库。")
  return prefix ? `${prefix.split(sep).join("/")}/${path}` : path
}

function mixedChanges(path: string) {
  return new Error(`无法确认 ${path} 只包含本轮改动，请检查该文件的 Git 差异。`)
}

export async function prepareTurnCommit(workspace: string, files: readonly StoredFileChange[], writeObjects = false) {
  const repo = await repository(workspace)
  const changes = files.map((file) => ({
    file, path: filePath(repo.root, workspace, file.path),
    from: file.fromPath === undefined ? undefined : filePath(repo.root, workspace, file.fromPath),
  }))
  const paths = new Set<string>()
  for (const { file, path, from } of changes) {
    if (paths.has(path) || from === path || (from && paths.has(from))) throw mixedChanges(file.path)
    if (from) paths.add(from)
    paths.add(path)
  }
  if (!paths.size) throw new Error("本轮没有可提交的文件。")

  const scratch = await mkdtemp(join(tmpdir(), "akoder-commit-"))
  try {
    const env: NodeJS.ProcessEnv = { GIT_INDEX_FILE: join(scratch, "index") }
    if (!writeObjects) {
      env.GIT_OBJECT_DIRECTORY = join(scratch, "objects")
      await mkdir(env.GIT_OBJECT_DIRECTORY)
      env.GIT_ALTERNATE_OBJECT_DIRECTORIES = JSON.stringify((await git(repo.root, [
        "rev-parse", "--path-format=absolute", "--git-path", "objects",
      ])).replace(/\n$/, ""))
    }
    await git(repo.root, ["read-tree", repo.base], env)
    const pathspec = join(scratch, "paths")
    await writeFile(pathspec, [...paths].join("\0") + "\0")
    await git(repo.root, ["add", "-A", `--pathspec-from-file=${pathspec}`, "--pathspec-file-nul"], env)
    const raw = (await git(repo.root, ["diff", "--cached", "--raw", "-z", "--no-renames", "--no-abbrev", repo.base, "--"], env)).split("\0")
    const staged = new Map<string, { modeBefore: string; modeAfter: string; before: string; after: string; status: string }>()
    for (let i = 0; i + 1 < raw.length; i += 2) {
      const [modeBefore, modeAfter, before, after, status] = raw[i].slice(1).split(" ")
      staged.set(raw[i + 1], { modeBefore, modeAfter, before, after, status })
    }
    for (const { file, path, from } of changes) {
      const source = staged.get(from ?? path)
      const destination = staged.get(path)
      if (!source || !destination || destination.status !== { added: "A", deleted: "D", modified: "M", renamed: "A" }[file.kind]
        || (file.kind === "renamed" && (!from || source.status !== "D")) || (from && file.kind !== "renamed")) {
        throw mixedChanges(file.path)
      }
      const { modeBefore } = source
      const { modeAfter } = destination
      if ((file.kind === "added" && modeAfter !== "100644")
        || (modeBefore !== "000000" && !/^100(644|755)$/.test(modeBefore))
        || (modeAfter !== "000000" && !/^100(644|755)$/.test(modeAfter))
        || (modeBefore !== "000000" && modeAfter !== "000000" && modeBefore !== modeAfter)) {
        throw mixedChanges(file.path)
      }
      const before = modeBefore === "000000" ? null : {
        path: file.fromPath ?? file.path, text: await git(repo.root, ["cat-file", "blob", source.before], env),
      }
      const after = modeAfter === "000000" ? null : {
        path: file.path, text: await git(repo.root, ["cat-file", "blob", destination.after], env),
      }
      if (before?.text.includes("\0") || after?.text.includes("\0") || formatFileCommit({ before, after }) !== file.patch) {
        throw mixedChanges(file.path)
      }
    }
    if (staged.size !== paths.size) throw new Error("待提交内容包含本轮以外的文件。")
    const tree = (await git(repo.root, ["write-tree"], env)).trim()
    const revision = createHash("sha256").update(JSON.stringify([repo.destination, repo.head, tree])).digest("hex")
    return { repo, tree, preview: commitPreview(repo, files, revision) }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}

export async function createTurnCommit(
  workspace: string, files: readonly StoredFileChange[], revision: string, message: string,
  record?: (receipt: TurnCommitReceipt) => void,
) {
  if (!message.trim() || message.length > 4096 || message.includes("\0")) throw new Error("请输入有效的提交消息。")
  const { repo, tree, preview } = await prepareTurnCommit(workspace, files, true)
  if (revision !== preview.revision) throw new Error("Git 状态已变化，请重新打开提交预览。")
  const lockPath = `${repo.index}.lock`
  const lock = await open(lockPath, "wx").catch((cause) => {
    throw new Error("无法锁定 Git 暂存区，请等待其他 Git 操作结束再试。", { cause })
  })
  let installedIndex = false
  try {
    const scratch = await mkdtemp(join(tmpdir(), "akoder-index-"))
    try {
      const index = join(scratch, "index")
      const env = { GIT_INDEX_FILE: index }
      await copyFile(repo.index, index).catch(async (error) => {
        if (error.code !== "ENOENT") throw error
        await git(repo.root, ["read-tree", repo.base], env)
      })
      await git(repo.root, ["read-tree", "-i", "-m", repo.base, tree], env)
      const commit = (await git(repo.root, ["commit-tree", tree, ...(repo.head ? ["-p", repo.head] : []), "-m", message.trim()])).trim()
      await lock.writeFile(await readFile(index))
      await lock.close()
      await checkGitState(repo.directory)
      if ((await git(repo.root, ["symbolic-ref", "-q", "HEAD"])).trim() !== repo.branchRef) throw new Error("当前分支已变化。")
      record?.({ commit, revision, destination: repo.destination })
      await git(repo.root, ["update-ref", "-m", "commit (Akoder)", repo.branchRef, commit, repo.head || "0".repeat(commit.length)])
      try {
        await rename(lockPath, repo.index)
        installedIndex = true
      } catch (cause) {
        await git(repo.root, ["update-ref", ...(repo.head ? [repo.branchRef, repo.head, commit] : ["-d", repo.branchRef, commit])])
        throw new Error("无法更新 Git 暂存区，本次提交已撤回。", { cause })
      }
      return commit
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  } finally {
    await lock.close()
    if (!installedIndex) await rm(lockPath, { force: true })
  }
}

export async function restoreTurnCommit(workspace: string, files: readonly StoredFileChange[], receipt: TurnCommitReceipt) {
  const repo = await repository(workspace)
  if (repo.destination !== receipt.destination) throw new Error("当前分支已变化，请切回提交时的分支。")
  if (!repo.head) return
  const reachable = await git(repo.root, ["merge-base", "--is-ancestor", receipt.commit, repo.head]).then(() => true, (error) => {
    if (error.cause?.code === 1) return false
    throw error
  })
  if (reachable) return { ...receipt, repo, preview: commitPreview(repo, files, receipt.revision) }
}
