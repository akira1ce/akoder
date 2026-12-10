import { create } from "zustand"
import type { HistoryPage, TaskSummary, TaskUpdate, Workspace } from "../../shared/workbench.ts"
import { emptyDraft } from "./constant.ts"
import type { Draft, Selection } from "./types.ts"

type CachedHistory =
  | { page?: undefined; pending: Pick<TaskUpdate, "revision" | "entries">[] }
  | { page: HistoryPage; revision: number }

interface WorkbenchState {
  workspaces: Workspace[]
  tasks: TaskSummary[]
  views: Partial<Record<string, TaskUpdate>>
  histories: Partial<Record<string, CachedHistory>>
  removedTasks: ReadonlySet<string>
  selection: Selection | null
  drafts: Partial<Record<string, Draft>>
}

export const useWorkbench = create<WorkbenchState>()(() => ({
  workspaces: [], tasks: [], views: {}, histories: {}, removedTasks: new Set(), selection: null, drafts: {},
}))

function updateHistory(history: CachedHistory | undefined, task: TaskUpdate, initial?: HistoryPage): CachedHistory | undefined {
  if (initial && !history?.page) {
    const finished = history?.pending.filter((turn) => turn.revision > task.revision) ?? []
    const page = finished.length ? { ...initial, entries: initial.entries.concat(finished.flatMap((turn) => turn.entries)) } : initial
    return { page, revision: finished.at(-1)?.revision ?? task.revision }
  }
  if (!history || !task.entries.length || task.status === "running" || task.status === "waiting") return history
  const { revision, entries } = task
  if (history.page) {
    return revision > history.revision ? { revision, page: { ...history.page, entries: history.page.entries.concat(entries) } } : history
  }
  if (revision <= (history.pending.at(-1)?.revision ?? -1)) return history
  return { pending: [...history.pending, { revision, entries }] }
}

export const workbenchActions = {
  load({ workspaces, tasks }: Pick<WorkbenchState, "workspaces" | "tasks">) {
    useWorkbench.setState((state) => {
      const byId = new Map(tasks.filter((item) => !state.removedTasks.has(item.id)).map((item) => [item.id, item]))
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
  beginHistory(id: string) {
    useWorkbench.setState((state) => {
      if (state.removedTasks.has(id) || state.histories[id]?.page) return state
      return { histories: { ...state.histories, [id]: { pending: [] } } }
    })
  },
  receiveTask(task: TaskUpdate, initial?: HistoryPage) {
    useWorkbench.setState((state) => {
      const { id, title, workspace, createdAt, status } = task
      if (state.removedTasks.has(id)) return state
      const oldHistory = state.histories[id]
      const history = updateHistory(oldHistory, task, initial)
      const histories = history === oldHistory ? state.histories : { ...state.histories, [id]: history }
      const previous = state.views[id]
      if (previous && previous.revision >= task.revision) return histories === state.histories ? state : { histories }

      const summary = { id, title, workspace, createdAt, status }
      const existing = state.tasks.find((item) => item.id === id)
      let tasks = state.tasks
      if (!existing) {
        tasks = [summary, ...tasks]
      } else if (existing.title !== title || existing.workspace !== workspace || existing.status !== status) {
        tasks = tasks.map((item) => (item.id === id ? summary : item))
      }
      return { tasks, views: { ...state.views, [id]: task }, histories }
    })
  },
  prependHistory(id: string, before: string, older: HistoryPage) {
    useWorkbench.setState((state) => {
      const history = state.histories[id]
      if (!history?.page || history.page.before !== before) return state
      const page = { entries: older.entries.concat(history.page.entries), before: older.before }
      return { histories: { ...state.histories, [id]: { ...history, page } } }
    })
  },
  select(selection: Selection) {
    useWorkbench.setState({ selection })
  },
  removeTask(id: string) {
    useWorkbench.setState((state) => {
      const task = state.tasks.find((item) => item.id === id)
      if (!task) return state

      const tasks = state.tasks.filter((item) => item.id !== id)
      const views = { ...state.views }
      const histories = { ...state.histories }
      const drafts = { ...state.drafts }
      delete views[id]
      delete histories[id]
      delete drafts[id]

      let selection = state.selection
      if (selection?.kind === "session" && selection.id === id) {
        const next = tasks.find((item) => item.workspace === task.workspace)
        selection = next ? { kind: "session", id: next.id } : { kind: "workspace", path: task.workspace }
      }
      return { tasks, views, histories, drafts, selection, removedTasks: new Set(state.removedTasks).add(id) }
    })
  },
  updateDraft(id: string, updates: Partial<Draft>) {
    useWorkbench.setState((state) => {
      if (state.removedTasks.has(id)) return state
      return { drafts: { ...state.drafts, [id]: { ...(state.drafts[id] ?? emptyDraft), ...updates } } }
    })
  },
}
