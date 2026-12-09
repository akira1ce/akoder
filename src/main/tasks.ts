import { createHash, randomUUID } from "node:crypto"
import { mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path"
import type { Api, Model } from "@earendil-works/pi-ai"
import {
  createAgentSession,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
  type AgentSession,
  type ModelRuntime,
} from "@earendil-works/pi-coding-agent"
import type { Activity, Approval, TaskSummary, TaskView, Workspace } from "../shared/workbench.ts"
import { createFileTools } from "./file-tools.ts"

type Message = AgentSession["messages"][number]
type PendingApproval = {
  request: Approval
  decision: Promise<boolean>
  settle: (approved: boolean) => void
}

interface Task {
  id: string
  workspace: string
  createdAt: number
  history: SessionManager
  session?: AgentSession
  controller?: AbortController
  run?: Promise<void>
  pending?: PendingApproval
  writing: boolean
  partial?: Message
  revision: number
  timer?: ReturnType<typeof setTimeout>
  error: string | null
}

function textOf(content: string | readonly { type: string; text?: string }[]): string {
  return typeof content === "string" ? content : content.filter((block) => block.type === "text")
    .map((block) => block.text).join("")
}

function activity(messages: readonly Message[]): Activity[] {
  const entries: Activity[] = []
  const tools = new Map<string, Extract<Activity, { role: "tool" }>>()
  for (const [index, message] of messages.entries()) {
    if (message.role === "user" || message.role === "assistant") {
      const text = textOf(message.content)
      if (text) entries.push({ id: `message-${index}`, role: message.role, text })
    }
    if (message.role === "assistant") {
      for (const block of message.content) {
        if (block.type !== "toolCall") continue
        const tool = {
          id: `tool-${index}-${block.id}`,
          role: "tool" as const,
          name: block.name,
          path: typeof block.arguments.path === "string" ? block.arguments.path : null,
          text: "",
          status: "running" as const,
        }
        tools.set(block.id, tool)
        entries.push(tool)
      }
    }
    if (message.role === "toolResult") {
      const tool = tools.get(message.toolCallId)
      if (!tool) continue
      const details = message.details as { patch?: unknown } | undefined
      const text = typeof details?.patch === "string" ? details.patch : textOf(message.content)
      tool.text = text.length > 8000 ? text.slice(0, 8000) + "\n…" : text
      tool.status = message.isError ? "error" : "done"
    }
  }
  return entries
}

function includesPath(parent: string, child: string): boolean {
  const path = relative(parent, child)
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

function workspaceSummary(path: string): Workspace {
  return { path, name: basename(path) || path }
}

export class Tasks {
  private readonly directory: string
  private readonly workspaceDirectory: string
  private readonly runtime: ModelRuntime
  private readonly model: Model<Api>
  private readonly notify: (task: TaskView) => void
  private readonly records = new Map<string, Task>()
  private readonly registeredWorkspaces = new Set<string>()

  private constructor(directory: string, runtime: ModelRuntime, model: Model<Api>, notify: (task: TaskView) => void) {
    this.directory = directory
    this.workspaceDirectory = join(dirname(directory), "workspaces")
    this.runtime = runtime
    this.model = model
    this.notify = notify
  }

  static async open(storage: string, runtime: ModelRuntime, model: Model<Api>, notify: (task: TaskView) => void) {
    await mkdir(storage, { recursive: true, mode: 0o700 })
    const directory = join(await realpath(storage), "tasks")
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const tasks = new Tasks(directory, runtime, model, notify)
    await mkdir(tasks.workspaceDirectory, { recursive: true, mode: 0o700 })
    for (const entry of await readdir(tasks.workspaceDirectory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".json")) continue
      try {
        const path = JSON.parse(await readFile(join(tasks.workspaceDirectory, entry.name), "utf8"))
        if (typeof path !== "string" || !isAbsolute(path)) throw new Error("无效的工作区记录")
        tasks.registeredWorkspaces.add(path)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn("无法打开工作区记录", entry.name)
      }
    }
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || !/^[0-9a-f-]{36}$/.test(entry.name)) continue
      const file = join(directory, entry.name, "task.json")
      try {
        const { workspace, createdAt } = JSON.parse(await readFile(file, "utf8"))
        if (typeof workspace !== "string" || !isAbsolute(workspace) || !Number.isFinite(createdAt)) {
          throw new Error("无效的任务记录")
        }
        tasks.add(entry.name, workspace, createdAt)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn("无法打开任务记录", entry.name)
      }
    }
    return tasks
  }

  private add(id: string, workspace: string, createdAt: number): Task {
    const task: Task = {
      id, workspace, createdAt, error: null, revision: 0, writing: false,
      history: SessionManager.continueRecent(workspace, join(this.directory, id, "session")),
    }
    this.records.set(id, task)
    return task
  }

  private async resolveWorkspace(path: string): Promise<string> {
    const workspace = await realpath(path)
    if (!(await stat(workspace)).isDirectory()) throw new Error("请选择一个文件夹")
    this.checkWorkspace(workspace)
    return workspace
  }

  async addWorkspace(path: string): Promise<Workspace> {
    const workspace = await this.resolveWorkspace(path)
    if (!this.registeredWorkspaces.has(workspace)) {
      const key = createHash("sha256").update(workspace).digest("hex")
      const file = join(this.workspaceDirectory, `${key}.json`)
      const temporary = `${file}.${randomUUID()}.tmp`
      try {
        await writeFile(temporary, JSON.stringify(workspace), { flag: "wx", mode: 0o600 })
        await rename(temporary, file)
        this.registeredWorkspaces.add(workspace)
      } catch (error) {
        await rm(temporary, { force: true })
        throw error
      }
    }
    return workspaceSummary(workspace)
  }

  private workspacePaths(): Set<string> {
    const paths = new Set(this.registeredWorkspaces)
    for (const task of this.records.values()) paths.add(task.workspace)
    return paths
  }

  listWorkspaces(): Workspace[] {
    return Array.from(this.workspacePaths(), workspaceSummary)
      .sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
  }

  async create(path: string): Promise<TaskView> {
    if (!this.workspacePaths().has(path)) throw new Error("请先添加工作区")
    const workspace = await this.resolveWorkspace(path)
    if (workspace !== path) throw new Error("工作目录的位置已变化，请重新选择")
    const id = randomUUID()
    const createdAt = Date.now()
    const directory = join(this.directory, id)
    await mkdir(directory, { mode: 0o700 })
    try {
      const temporary = join(directory, "task.tmp")
      await writeFile(temporary, JSON.stringify({ workspace, createdAt }), { flag: "wx", mode: 0o600 })
      await rename(temporary, join(directory, "task.json"))
      return this.view(this.add(id, workspace, createdAt))
    } catch (error) {
      await rm(directory, { recursive: true, force: true })
      throw error
    }
  }

  private checkWorkspace(workspace: string) {
    const storage = dirname(this.directory)
    if (includesPath(workspace, storage) || includesPath(storage, workspace)) {
      throw new Error("请选择与 Akoder 应用数据分开的工作目录")
    }
  }

  private record(id: string): Task {
    const task = this.records.get(id)
    if (!task) throw new Error("找不到这个任务")
    return task
  }

  private messages(task: Task): readonly Message[] {
    return task.session?.messages ?? task.history.buildSessionContext().messages
  }

  private summary(task: Task, messages = this.messages(task)): TaskSummary {
    const first = messages.find((message) => message.role === "user")
    const title = first?.role === "user" ? textOf(first.content).replace(/\s+/g, " ").slice(0, 64) : "新会话"
    const status = task.pending ? "waiting" : task.controller ? "running" : task.error ? "error" : "idle"
    return { id: task.id, workspace: task.workspace, createdAt: task.createdAt, title, status }
  }

  list(): TaskSummary[] {
    return Array.from(this.records.values(), (task) => this.summary(task))
      .sort((a, b) => b.createdAt - a.createdAt)
  }

  private view(task: Task): TaskView {
    const messages = this.messages(task)
    return {
      ...this.summary(task, messages),
      revision: task.revision,
      entries: activity(task.partial && messages.at(-1) !== task.partial ? [...messages, task.partial] : messages),
      approval: task.pending?.request ?? null,
      error: task.error,
    }
  }

  get(id: string): TaskView {
    return this.view(this.record(id))
  }

  private publish(task: Task) {
    clearTimeout(task.timer)
    task.timer = undefined
    task.revision += 1
    this.notify(this.view(task))
  }

  private async session(task: Task): Promise<AgentSession> {
    if (task.session) return task.session
    const settingsManager = SettingsManager.inMemory({}, { projectTrusted: false })
    const agentDir = join(this.directory, task.id, "pi")
    const resourceLoader = new DefaultResourceLoader({
      cwd: task.workspace, agentDir, settingsManager,
      noExtensions: true, noSkills: true, noThemes: true, noPromptTemplates: true, noContextFiles: true,
    })
    await resourceLoader.reload()
    const customTools = createFileTools(task.workspace, (change, signal) => this.approve(task, change, signal))
    const { session } = await createAgentSession({
      cwd: task.workspace, agentDir, modelRuntime: this.runtime, model: this.model,
      sessionManager: task.history, settingsManager, resourceLoader,
      tools: customTools.map((tool) => tool.name), customTools,
    })
    session.subscribe((event) => {
      if (event.type === "message_update") task.partial = event.message
      if (event.type === "message_end") task.partial = undefined
      task.timer ??= setTimeout(() => this.publish(task), 32)
    })
    task.session = session
    return session
  }

  start(id: string, input: string) {
    const task = this.record(id)
    const prompt = input.trim()
    if (!prompt) throw new Error("请输入任务内容")
    if (task.controller) throw new Error("这个任务还在运行")
    const controller = new AbortController()
    task.controller = controller
    task.error = null
    task.run = this.run(task, prompt, controller.signal)
    this.publish(task)
  }

  private async run(task: Task, prompt: string, signal: AbortSignal) {
    try {
      this.checkWorkspace(task.workspace)
      if (await realpath(task.workspace) !== task.workspace) throw new Error("工作目录的位置已变化，请重新选择")
      const session = await this.session(task)
      if (signal.aborted) return
      await session.prompt(prompt)
      const last = session.messages.at(-1)
      if (last?.role === "assistant" && last.stopReason === "error") {
        throw new Error(last.errorMessage || "模型请求失败")
      }
    } catch (error) {
      if (!signal.aborted) task.error = error instanceof Error ? error.message : String(error)
    } finally {
      task.pending?.settle(false)
      task.writing = false
      task.partial = undefined
      task.controller = undefined
      task.run = undefined
      this.publish(task)
    }
  }

  private async approve(task: Task, change: Omit<Approval, "id">, toolSignal: AbortSignal | undefined) {
    const runSignal = task.controller?.signal
    if (!runSignal) return false
    const signal = toolSignal ? AbortSignal.any([runSignal, toolSignal]) : runSignal
    while (task.pending) await task.pending.decision
    if (signal.aborted) return false
    for (const other of this.records.values()) {
      if (other === task || !other.writing) continue
      if (includesPath(other.workspace, task.workspace) || includesPath(task.workspace, other.workspace)) {
        throw new Error("此工作目录已有写入任务，请等它结束后再修改")
      }
    }
    task.writing = true
    const { promise: decision, resolve } = Promise.withResolvers<boolean>()
    const request = { ...change, id: randomUUID() }
    const settle = (approved: boolean) => {
      if (task.pending?.request !== request) return
      signal.removeEventListener("abort", abort)
      task.pending = undefined
      resolve(approved && !signal.aborted)
      this.publish(task)
    }
    const abort = () => settle(false)
    task.pending = { request, decision, settle }
    signal.addEventListener("abort", abort, { once: true })
    this.publish(task)
    return decision
  }

  reply(id: string, approvalId: string, approved: boolean) {
    const { pending } = this.record(id)
    if (!pending || pending.request.id !== approvalId) throw new Error("这次确认已结束")
    pending.settle(approved)
  }

  async cancel(id: string) {
    const task = this.record(id)
    if (!task.controller) return
    const run = task.run
    const abort = task.session?.abort()
    task.controller.abort()
    await abort
    await run
  }

  async close() {
    await Promise.allSettled([...this.records.keys()].map((id) => this.cancel(id)))
    for (const task of this.records.values()) {
      clearTimeout(task.timer)
      task.session?.dispose()
    }
  }
}
