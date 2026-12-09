import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron"
import type { TaskView, WorkbenchApi } from "../shared/workbench.ts"

const workbench: WorkbenchApi = {
  getState: () => ipcRenderer.invoke("workbench:getState"),
  addWorkspace: () => ipcRenderer.invoke("workbench:addWorkspace"),
  createTask: (workspace) => ipcRenderer.invoke("workbench:createTask", workspace),
  getTask: (id) => ipcRenderer.invoke("workbench:getTask", id),
  runTask: (id, prompt) => ipcRenderer.invoke("workbench:runTask", id, prompt),
  cancelTask: (id) => ipcRenderer.invoke("workbench:cancelTask", id),
  replyToApproval: (id, approvalId, approved) => ipcRenderer.invoke("workbench:replyToApproval", id, approvalId, approved),
  saveApiKey: (key) => ipcRenderer.invoke("workbench:saveApiKey", key),
  onTaskUpdate: (listener) => {
    const receive = (_event: IpcRendererEvent, task: TaskView) => listener(task)
    ipcRenderer.on("workbench:taskUpdate", receive)
    return () => ipcRenderer.removeListener("workbench:taskUpdate", receive)
  },
}

contextBridge.exposeInMainWorld("akoder", workbench)
