import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron"
import type { TaskUpdate, WorkbenchApi } from "@/shared/workbench.ts"

const workbench: WorkbenchApi = {
  getAppInfo: () => ipcRenderer.invoke("workbench:getAppInfo"),
  getState: () => ipcRenderer.invoke("workbench:getState"),
  addWorkspace: () => ipcRenderer.invoke("workbench:addWorkspace"),
  createTask: (workspace) => ipcRenderer.invoke("workbench:createTask", workspace),
  forkTask: (id, entryId) => ipcRenderer.invoke("workbench:forkTask", id, entryId),
  deleteTask: (id) => ipcRenderer.invoke("workbench:deleteTask", id),
  removeWorkspace: (path) => ipcRenderer.invoke("workbench:removeWorkspace", path),
  renameTask: (id, title) => ipcRenderer.invoke("workbench:renameTask", id, title),
  getTask: (id) => ipcRenderer.invoke("workbench:getTask", id),
  getTaskQuestions: (id) => ipcRenderer.invoke("workbench:getTaskQuestions", id),
  getTaskHistory: (id, before) => ipcRenderer.invoke("workbench:getTaskHistory", id, before),
  getChangeDiff: (id, changesId, fileId) => ipcRenderer.invoke("workbench:getChangeDiff", id, changesId, fileId),
  searchTaskFiles: (id, query) => ipcRenderer.invoke("workbench:searchTaskFiles", id, query),
  saveTaskAttachment: (id, name, data) => ipcRenderer.invoke("workbench:saveTaskAttachment", id, name, data),
  setTaskModel: (id, model) => ipcRenderer.invoke("workbench:setTaskModel", id, model),
  setTaskAutoApprove: (id, enabled) => ipcRenderer.invoke("workbench:setTaskAutoApprove", id, enabled),
  compactTask: (id) => ipcRenderer.invoke("workbench:compactTask", id),
  runTask: (id, prompt) => ipcRenderer.invoke("workbench:runTask", id, prompt),
  cancelTask: (id) => ipcRenderer.invoke("workbench:cancelTask", id),
  replyToApproval: (id, approvalId, approved) => ipcRenderer.invoke("workbench:replyToApproval", id, approvalId, approved),
  steerTask: (id, prompt, mode) => ipcRenderer.invoke("workbench:steerTask", id, prompt, mode),
  removeQueuedTask: (id, mode, text) => ipcRenderer.invoke("workbench:removeQueuedTask", id, mode, text),
  saveProfile: (name) => ipcRenderer.invoke("workbench:saveProfile", name),
  saveAppearance: (appearance) => ipcRenderer.invoke("workbench:saveAppearance", appearance),
  listSkills: () => ipcRenderer.invoke("workbench:listSkills"),
  getMcp: () => ipcRenderer.invoke("workbench:getMcp"),
  revealMcp: () => ipcRenderer.invoke("workbench:revealMcp"),
  previewMcp: (text) => ipcRenderer.invoke("workbench:previewMcp", text),
  mergeMcp: (text) => ipcRenderer.invoke("workbench:mergeMcp", text),
  getAgentPrompt: () => ipcRenderer.invoke("workbench:getAgentPrompt"),
  saveAgentPrompt: (prompt) => ipcRenderer.invoke("workbench:saveAgentPrompt", prompt),
  revealAgentPrompt: () => ipcRenderer.invoke("workbench:revealAgentPrompt"),
  exportBackup: (includeKeys) => ipcRenderer.invoke("workbench:exportBackup", includeKeys),
  pickBackup: () => ipcRenderer.invoke("workbench:pickBackup"),
  applyBackup: () => ipcRenderer.invoke("workbench:applyBackup"),
  saveProvider: (provider) => ipcRenderer.invoke("workbench:saveProvider", provider),
  deleteProvider: (id) => ipcRenderer.invoke("workbench:deleteProvider", id),
  setTheme: (theme) => ipcRenderer.invoke("workbench:setTheme", theme),
  startTerminal: (id, cwd, cols, rows) => ipcRenderer.invoke("workbench:startTerminal", id, cwd, cols, rows),
  writeTerminal: (id, data) => ipcRenderer.invoke("workbench:writeTerminal", id, data),
  resizeTerminal: (id, cols, rows) => ipcRenderer.invoke("workbench:resizeTerminal", id, cols, rows),
  closeTerminal: (id) => ipcRenderer.invoke("workbench:closeTerminal", id),
  onTaskUpdate: (listener) => {
    const receive = (_event: IpcRendererEvent, task: TaskUpdate) => listener(task)
    ipcRenderer.on("workbench:taskUpdate", receive)
    return () => ipcRenderer.removeListener("workbench:taskUpdate", receive)
  },
  onFocusTask: (listener) => {
    const receive = (_event: IpcRendererEvent, taskId: string) => listener(taskId)
    ipcRenderer.on("workbench:focusTask", receive)
    return () => ipcRenderer.removeListener("workbench:focusTask", receive)
  },
  onTerminalData: (listener) => {
    const receive = (_event: IpcRendererEvent, id: string, chunk: string) => listener(id, chunk)
    ipcRenderer.on("workbench:terminalData", receive)
    return () => ipcRenderer.removeListener("workbench:terminalData", receive)
  },
  onTerminalExit: (listener) => {
    const receive = (_event: IpcRendererEvent, id: string) => listener(id)
    ipcRenderer.on("workbench:terminalExit", receive)
    return () => ipcRenderer.removeListener("workbench:terminalExit", receive)
  },
  consumeFocusRequest: () => ipcRenderer.invoke("workbench:consumeFocusRequest"),
}

contextBridge.exposeInMainWorld("akoder", workbench)
