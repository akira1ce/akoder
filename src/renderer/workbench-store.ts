import { create } from "zustand"
import type { ModelStatus, TaskSummary, TaskView, WorkbenchApi } from "../shared/workbench.ts"

interface WorkbenchState {
  tasks: TaskSummary[]
  views: Partial<Record<string, TaskView>>
  model: ModelStatus | null
}

export const useWorkbench = create<WorkbenchState>()(() => ({ tasks: [], views: {}, model: null }))

export const workbenchActions = {
  load({ tasks, model }: Awaited<ReturnType<WorkbenchApi["getState"]>>) {
    useWorkbench.setState((state) => {
      const byId = new Map(tasks.map((item) => [item.id, item]))
      for (const item of state.tasks) {
        if (state.views[item.id]) byId.set(item.id, item)
      }
      return { tasks: [...byId.values()].sort((a, b) => b.createdAt - a.createdAt), model }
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
  setModel(model: ModelStatus) {
    useWorkbench.setState({ model })
  },
}
