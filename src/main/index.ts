import { randomUUID } from "node:crypto"
import { readFile, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { InMemoryCredentialStore, InMemoryModelsStore } from "@earendil-works/pi-ai"
import { app, BrowserWindow, dialog, ipcMain, safeStorage } from "electron"
import type { ModelStatus } from "../shared/workbench.ts"

const provider = "deepseek"
const modelId = "deepseek-flash"
let window: BrowserWindow | undefined

function openWindow() {
  const desktop = new BrowserWindow({
    title: "Akoder",
    width: 1240,
    height: 840,
    minWidth: 700,
    minHeight: 520,
    show: false,
    backgroundColor: "#f8f9fc",
    webPreferences: {
      preload: fileURLToPath(new URL("../preload/index.cjs", import.meta.url)),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  window = desktop
  desktop.webContents.setWindowOpenHandler(() => ({ action: "deny" }))
  desktop.webContents.on("will-navigate", (event) => event.preventDefault())
  desktop.once("ready-to-show", () => desktop.show())
  desktop.once("closed", () => { window = undefined })
  const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
  return devUrl ? desktop.loadURL(devUrl) : desktop.loadFile(fileURLToPath(new URL("../renderer/index.html", import.meta.url)))
}

function handle(channel: string, callback: (...args: unknown[]) => unknown) {
  ipcMain.handle(`workbench:${channel}`, (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame !== event.sender.mainFrame) {
      throw new Error("无权访问工作台")
    }
    return callback(...args)
  })
}

function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("输入不能为空")
  return value.trim()
}

async function start() {
  const storage = app.getPath("userData")
  process.env.PI_CODING_AGENT_DIR = join(storage, "pi")
  const [{ ModelRuntime }, { Tasks }] = await Promise.all([
    import("@earendil-works/pi-coding-agent"),
    import("./tasks.ts"),
  ])
  const keyFile = join(storage, "deepseek.key")
  const runtime = await ModelRuntime.create({
    credentials: new InMemoryCredentialStore(),
    modelsStore: new InMemoryModelsStore(),
    modelsPath: null,
    refreshOnCreate: false,
  })
  const model = runtime.getModel(provider, modelId)
  if (!model) throw new Error("找不到 DeepSeek 模型配置")

  const stored = await readFile(keyFile).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error
    return null
  })
  let configured = false
  if (stored && safeStorage.isEncryptionAvailable()) {
    try {
      await runtime.setRuntimeApiKey(provider, safeStorage.decryptString(stored))
      configured = true
    } catch {
      // A key copied from another account needs to be entered again.
    }
  }

  const status = (): ModelStatus => ({ name: "DeepSeek", modelId, configured })
  const tasks = await Tasks.open(storage, runtime, model, (task) => {
    const contents = window?.webContents
    if (contents && !contents.isDestroyed()) contents.send("workbench:taskUpdate", task)
  })
  handle("getState", () => ({ workspaces: tasks.listWorkspaces(), tasks: tasks.list(), model: status() }))
  handle("addWorkspace", async () => {
    const desktop = window
    if (!desktop) return null
    const selection = await dialog.showOpenDialog(desktop, { title: "添加工作区", properties: ["openDirectory"] })
    const path = selection.filePaths[0]
    return selection.canceled || !path ? null : tasks.addWorkspace(path)
  })
  handle("createTask", (workspace) => {
    if (typeof workspace !== "string") throw new Error("无效的工作区")
    return tasks.create(workspace)
  })
  handle("getTask", (id) => tasks.get(text(id)))
  handle("runTask", (id, prompt) => {
    if (!configured) throw new Error("请先设置 DeepSeek API Key")
    tasks.start(text(id), text(prompt))
  })
  handle("cancelTask", (id) => tasks.cancel(text(id)))
  handle("replyToApproval", (id, approvalId, approved) => {
    if (typeof approved !== "boolean") throw new Error("无效的审批结果")
    tasks.reply(text(id), text(approvalId), approved)
  })

  let savingKey = false
  handle("saveApiKey", async (value) => {
    const key = text(value)
    if (/\s/u.test(key) || key.length > 2048) throw new Error("API Key 格式无效")
    if (!safeStorage.isEncryptionAvailable()) throw new Error("系统密钥存储不可用")
    if (savingKey) throw new Error("正在保存 API Key")
    savingKey = true
    const temporary = `${keyFile}.${randomUUID()}`
    try {
      await writeFile(temporary, safeStorage.encryptString(key), { flag: "wx", mode: 0o600 })
      await rename(temporary, keyFile)
      await runtime.setRuntimeApiKey(provider, key)
      configured = true
      return status()
    } finally {
      savingKey = false
      await rm(temporary, { force: true })
    }
  })

  app.once("before-quit", (event) => {
    event.preventDefault()
    void tasks.close().finally(() => app.quit())
  })

  await openWindow()
  app.on("activate", () => {
    if (!window) void openWindow().catch(showStartupError)
  })
}

function showStartupError(error: unknown) {
  dialog.showErrorBox("Akoder 无法启动", error instanceof Error ? error.message : String(error))
  app.quit()
}

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })
  void app.whenReady().then(start).catch(showStartupError)
} else {
  app.quit()
}
