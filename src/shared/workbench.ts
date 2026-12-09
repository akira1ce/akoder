export type TaskStatus = "idle" | "running" | "waiting" | "error"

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
  getState(): Promise<{ tasks: TaskSummary[]; model: ModelStatus }>
  createTask(): Promise<TaskView | null>
  getTask(taskId: string): Promise<TaskView>
  runTask(taskId: string, prompt: string): Promise<void>
  cancelTask(taskId: string): Promise<void>
  replyToApproval(taskId: string, approvalId: string, approved: boolean): Promise<void>
  saveApiKey(key: string): Promise<ModelStatus>
  onTaskUpdate(listener: (task: TaskView) => void): () => void
}
