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

export type Activity =
  | { id: string; role: "user" | "assistant"; text: string }
  | {
      id: string
      role: "tool"
      name: string
      path: string | null
      status: "running" | "done" | "error"
      text: string
    }

export interface Approval {
  id: string
  path: string
  patch: string
}

export interface TaskView extends TaskSummary {
  revision: number
  entries: Activity[]
  approval: Approval | null
  error: string | null
}

export interface ModelStatus {
  name: "DeepSeek"
  modelId: string
  configured: boolean
}

export interface WorkbenchApi {
  getState(): Promise<{ workspaces: Workspace[]; tasks: TaskSummary[]; model: ModelStatus }>
  addWorkspace(): Promise<Workspace | null>
  createTask(workspace: string): Promise<TaskView>
  getTask(taskId: string): Promise<TaskView>
  runTask(taskId: string, prompt: string): Promise<void>
  cancelTask(taskId: string): Promise<void>
  replyToApproval(taskId: string, approvalId: string, approved: boolean): Promise<void>
  saveApiKey(key: string): Promise<ModelStatus>
  onTaskUpdate(listener: (task: TaskView) => void): () => void
}
