import type { ModelRef, ProviderView, SaveProviderInput } from "./providers.ts"

export const maxClipboardFileBytes = 20 * 1024 * 1024

export type TaskStatus = "idle" | "running" | "waiting" | "error"

export interface Workspace {
  path: string
  name: string
}

export interface TaskSummary {
  id: string
  title: string
  workspace: string
  createdAt: number
  status: TaskStatus
}

export interface ChangedFile {
  id: string
  path: string
  kind: "added" | "modified" | "deleted" | "renamed"
  fromPath?: string
  additions: number
  deletions: number
}

/** What the provider reported for every model request in one turn. */
export interface TurnUsage {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  /** Model requests the turn sent; each one resends the whole transcript. */
  requests: number
  /** 0 when the catalog has no price for the model, which hides the amount. */
  cost: number
}

export type Activity =
  /** `at` is the entry's wall clock time in ms, used for the timestamp under the message. */
  | { id: string; role: "user"; text: string; at?: number }
  /** `usage` covers the whole turn and rides on its last reply, beside the timestamp. */
  | { id: string; role: "assistant"; text: string; modelId: string; at?: number; usage?: TurnUsage }
  | { id: string; role: "assistant-status"; text: string }
  | { id: string; role: "changes"; files: ChangedFile[] }
  | {
      id: string
      role: "tool"
      name: string
      path: string | null
      status: "running" | "done" | "error"
      text: string
    }

export type TurnChanges = Extract<Activity, { role: "changes" }>

export type Theme = "light" | "dark" | "system"

export interface Approval {
  id: string
  /** A file change shows its patch; a command shows the command and warns it runs outside the sandbox. */
  kind: "file" | "command"
  path: string
  patch: string
}

export interface TaskQuestion {
  id: string
  text: string
}

export interface HistoryPage {
  entries: Activity[]
  before: string | null
}

export interface McpServerView {
  name: string
  kind: "stdio" | "http"
  /** The command for a stdio server, the URL for an HTTP one. */
  target: string
  enabled: boolean
  exposure: string
  description?: string
}

export interface McpImportPreview {
  /** What the paste would add, with the same shape the list uses. */
  servers: McpServerView[]
  errors: string[]
  /** Names that already exist in `mcp.json`; the import is refused while any remain. */
  conflicts: string[]
}

export interface McpView {
  path: string
  exists: boolean
  text: string
  servers: McpServerView[]
  errors: string[]
}

export interface SkillSummary {
  name: string
  description: string
  /** The SKILL.md itself. */
  path: string
  /** Directory the skill's relative references resolve against. */
  baseDir: string
}

export interface SkillsView {
  directory: string
  skills: SkillSummary[]
  /** Files the loader could not read, so a broken skill is visible rather than silent. */
  problems: string[]
}

/** Fonts the whole workbench uses; empty fields keep the built-in stacks. */
export interface WorkbenchAppearance {
  fontFamily: string
  monoFontFamily: string
}

/** What an import would replace, shown before anything is written. */
export interface BackupSummary {
  path: string
  /** ISO time the backup was written, when the file says so. */
  exportedAt: string | null
  providers: number
  /** Providers whose backup carries a plaintext key. */
  keys: number
  appearance: boolean
  theme: boolean
}

/** The agent instructions shown in settings; the body is stored as `AGENTS.md` on disk. */
export interface AgentPrompt {
  name: string
  description: string
  content: string
  /** Absolute path of the file, so the UI can show where it lives. */
  path: string
}

export type SaveAgentPromptInput = Pick<AgentPrompt, "name" | "description" | "content">

export interface TaskContext {
  tokens: number | null
  contextWindow: number
  maxTokens: number
  autoCompaction: boolean
  compacting: boolean
}

export interface TaskUpdate extends TaskSummary {
  model: ModelRef | null
  autoApprove: boolean
  context: TaskContext | null
  revision: number
  entries: Activity[]
  approval: Approval | null
  /** Set when the last turn stopped at the model's output limit instead of finishing. */
  truncated: boolean
  /** Messages typed while the turn was running, waiting to be delivered. */
  queue: { steering: string[]; followUp: string[] }
  error: string | null
}

export interface TaskView extends TaskUpdate {
  history: HistoryPage
}

/** Versions shown on the about page. */
export interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
}

export interface WorkbenchApi {
  getAppInfo(): Promise<AppInfo>
  getState(): Promise<{
    workspaces: Workspace[]
    tasks: TaskSummary[]
    providers: ProviderView[]
    user: string
    appearance: WorkbenchAppearance
    /** The saved mode, so an import can repaint the window with it. */
    theme: Theme
  }>
  addWorkspace(): Promise<Workspace | null>
  createTask(workspace: string): Promise<TaskUpdate>
  forkTask(taskId: string, entryId: string): Promise<TaskUpdate>
  deleteTask(taskId: string): Promise<void>
  /** Unregisters the workspace and deletes its sessions; the folder on disk stays. */
  removeWorkspace(path: string): Promise<void>
  renameTask(taskId: string, title: string): Promise<TaskUpdate>
  getTask(taskId: string): Promise<TaskView>
  getTaskQuestions(taskId: string): Promise<TaskQuestion[]>
  getTaskHistory(taskId: string, before: string): Promise<HistoryPage>
  getChangeDiff(taskId: string, changesId: string, fileId: string): Promise<string>
  searchTaskFiles(taskId: string, query: string): Promise<string[]>
  saveTaskAttachment(taskId: string, name: string, data: ArrayBuffer): Promise<string>
  setTaskModel(taskId: string, model: ModelRef): Promise<TaskUpdate>
  /** While enabled, file mutations skip the per-change confirmation for this session. */
  setTaskAutoApprove(taskId: string, enabled: boolean): Promise<TaskUpdate>
  compactTask(taskId: string): Promise<void>
  runTask(taskId: string, prompt: string): Promise<TaskUpdate>
  cancelTask(taskId: string): Promise<void>
  replyToApproval(taskId: string, approvalId: string, approved: boolean): Promise<void>
  /**
   * Adds an instruction to the running turn: `steer` delivers it at the next step,
   * `followUp` waits until the turn ends.
   */
  steerTask(taskId: string, prompt: string, mode: "steer" | "followUp"): Promise<TaskUpdate>
  /** Drops one queued instruction, keeping the rest in order. */
  removeQueuedTask(taskId: string, mode: "steer" | "followUp", text: string): Promise<TaskUpdate>
  /** Sets the display name in the sidebar footer; an empty name falls back to the system account. */
  saveProfile(name: string): Promise<{ user: string }>
  saveAppearance(appearance: WorkbenchAppearance): Promise<WorkbenchAppearance>
  /** Read-only list of the skills the agent gets, from `~/.agents/skills`. */
  listSkills(): Promise<SkillsView>
  /** The app's MCP servers, stored in `<userData>/mcp.json`. */
  getMcp(): Promise<McpView>
  /** Shows `mcp.json` in Finder, or its folder while the file does not exist yet. */
  revealMcp(): Promise<void>
  previewMcp(text: string): Promise<McpImportPreview>
  /** Adds pasted servers and keeps the existing ones; throws when a name is already taken. */
  mergeMcp(text: string): Promise<McpView>
  getAgentPrompt(): Promise<AgentPrompt>
  saveAgentPrompt(prompt: SaveAgentPromptInput): Promise<AgentPrompt>
  /** Shows `AGENTS.md` in Finder, or its folder while the file does not exist yet. */
  revealAgentPrompt(): Promise<void>
  /** Writes providers, theme, fonts and profile to one JSON file; returns its path. */
  exportBackup(includeKeys: boolean): Promise<string | null>
  /** Asks for a backup file and summarizes it, without touching any setting yet. */
  pickBackup(): Promise<BackupSummary | null>
  /** Applies the file last picked by `pickBackup`, replacing the settings it carries. */
  applyBackup(): Promise<BackupSummary>
  saveProvider(provider: SaveProviderInput): Promise<ProviderView>
  deleteProvider(providerId: string): Promise<void>
  setTheme(theme: Theme): Promise<void>
  /** Opens a shell in `cwd`; the id is the renderer's, so output can arrive before the call returns. */
  startTerminal(id: string, cwd: string, cols: number, rows: number): Promise<void>
  writeTerminal(id: string, data: string): Promise<void>
  resizeTerminal(id: string, cols: number, rows: number): Promise<void>
  closeTerminal(id: string): Promise<void>
  onTerminalData(listener: (id: string, chunk: string) => void): () => void
  onTerminalExit(listener: (id: string) => void): () => void
  onTaskUpdate(listener: (task: TaskUpdate) => void): () => void
  /** Sent when a notification or an `akoder://` URL asks for a session. */
  onFocusTask(listener: (taskId: string) => void): () => void
  /** Takes the session such a request asked for before this renderer existed, clearing it. */
  consumeFocusRequest(): Promise<string | null>
}
