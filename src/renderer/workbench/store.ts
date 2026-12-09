import { create } from "zustand"
import type { TaskSummary, TaskView, Workspace } from "../../shared/workbench.ts"
import { emptyDraft } from "./constant.ts"
import type { Draft, Selection } from "./types.ts"

interface WorkbenchState {
  workspaces: Workspace[]
  tasks: TaskSummary[]
  views: Partial<Record<string, TaskView>>
  selection: Selection | null
  drafts: Partial<Record<string, Draft>>
}

export const useWorkbench = create<WorkbenchState>()(() => ({
  workspaces: [], tasks: [], views: {}, selection: null, drafts: {},
}))

export const workbenchActions = {
  load({ workspaces, tasks }: Pick<WorkbenchState, "workspaces" | "tasks">) {
    useWorkbench.setState((state) => {
      const byId = new Map(tasks.map((item) => [item.id, item]))
      for (const item of state.tasks) {
        if (state.views[item.id]) byId.set(item.id, item)
      }
      const summaries = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt)
      const recent = summaries[0]
      const workspace = workspaces[0]
      const initial: Selection | null = recent ? { kind: "session", id: recent.id }
        : workspace ? { kind: "workspace", path: workspace.path } : null
      return { workspaces, tasks: summaries, selection: state.selection ?? initial }
    })
  },
  receiveWorkspace(workspace: Workspace) {
    useWorkbench.setState((state) => {
      if (state.workspaces.some((item) => item.path === workspace.path)) return state
      return {
        workspaces: [...state.workspaces, workspace].sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path)),
      }
    })
  },
  receiveTask(task: TaskView) {
    useWorkbench.setState((state) => {
      const { id, title, workspace, createdAt, status } = task
      const previous = state.views[id]
      if (previous && previous.revision >= task.revision) return state

      const summary = { id, title, workspace, createdAt, status }
      const existing = state.tasks.find((item) => item.id === id)
      let tasks = state.tasks
      if (!existing) {
        tasks = [summary, ...tasks]
      } else if (existing.title !== title || existing.workspace !== workspace || existing.status !== status) {
        tasks = tasks.map((item) => (item.id === id ? summary : item))
      }
      return { tasks, views: { ...state.views, [id]: task } }
    })
  },
  select(selection: Selection) {
    useWorkbench.setState({ selection })
  },
  updateDraft(id: string, updates: Partial<Draft>) {
    useWorkbench.setState((state) => ({
      drafts: { ...state.drafts, [id]: { ...(state.drafts[id] ?? emptyDraft), ...updates } },
    }))
  },
}
