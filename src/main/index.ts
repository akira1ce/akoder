import { existsSync } from "node:fs"
import { readFile, mkdir, writeFile } from "node:fs/promises"
import { userInfo } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, safeStorage, shell, type MenuItemConstructorOptions } from "electron"
import { readAgentPrompt, agentPromptFile, saveAgentPrompt } from "./agent-prompt.ts"
import { buildBackup, parseBackup, summarizeBackup, type BackupPayload } from "./backup.ts"
import { listSkills } from "./skills.ts"
import { mergeMcp, mcpConfigFile, previewMcp, readMcp } from "./mcp.ts"
import { hydratePath } from "./shell-path.ts"
import { closeTerminal, closeTerminals, openTerminal, resizeTerminal, writeTerminal } from "./terminal.ts"
import { taskIdFromUrl } from "./akoder-url.ts"
import { Settings } from "./settings.ts"
import type { TaskEvent } from "./tasks.ts"
import type { SaveAgentPromptInput } from "@/shared/workbench.ts"
import { ensureVibeIslandManifest, notifyVibeIsland, toVibeIslandEvent } from "./vibe-island.ts"

const background = { light: "#ffffff", dark: "#1b1b1f" } as const

// Matches the appId in electron-builder.yml; Windows uses it for notifications.
app.setAppUserModelId("com.akoder.app")

let window: BrowserWindow | undefined
/** A task a URL or notification asked for before the window could take it. */
let pendingFocus: string | null = null

function openWindow() {
  const dark = nativeTheme.shouldUseDarkColors
  const desktop = new BrowserWindow({
    title: "Akoder",
    width: 1240,
    height: 840,
    minWidth: 700,
    minHeight: 520,
    show: false,
    backgroundColor: dark ? background.dark : background.light,
    ...(process.platform === "darwin" && {
      titleBarStyle: "hiddenInset" as const,
      trafficLightPosition: { x: 16, y: 14 },
    }),
    webPreferences: {
      preload: fileURLToPath(new URL("../preload/index.cjs", import.meta.url)),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  window = desktop
  desktop.webContents.setWindowOpenHandler(({ url, disposition, postBody }) => {
    const destination = URL.parse(url)
    if (!postBody && (disposition === "foreground-tab" || disposition === "background-tab") &&
      destination && (destination.protocol === "https:" || destination.protocol === "http:") &&
      !destination.username && !destination.password) {
      void shell.openExternal(destination.href).catch(() => console.warn("无法打开外部链接"))
    }
    return { action: "deny" }
  })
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

function textValue(value: unknown): string {
  if (typeof value !== "string") throw new Error("无效的内容")
  return value
}

function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("输入不能为空")
  return value.trim()
}

/** Terminal size comes from the renderer, so anything unusable falls back to 80x24. */
function size(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 2 && number <= 1000 ? Math.trunc(number) : 0
}

/** Mirrors a task's life cycle into Vibe Island's notch card, when the app is installed. */
function relayToVibeIsland(task: { id: string; workspace: string }, event: TaskEvent) {
  notifyVibeIsland(toVibeIslandEvent(task, event))
}

async function start() {
  const storage = app.getPath("userData")
  // MCP servers spawn by command name, so a packaged app needs the user's real PATH.
  void hydratePath()
  process.env.PI_CODING_AGENT_DIR = join(storage, "pi")
  const [{ Providers, parseModelRef }, { Tasks }] = await Promise.all([
    import("./providers.ts"),
    import("./tasks.ts"),
  ])
  const settings = await Settings.open(storage)
  const savedTheme = settings.current.theme
  if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") nativeTheme.themeSource = savedTheme
  const providers = await Providers.open(settings, safeStorage)
  ensureVibeIslandManifest()
  const tasks = await Tasks.open(storage, providers, (task) => send("taskUpdate", task), relayToVibeIsland)
  /** The window can be closed while a task or a shell keeps running. */
  function send(channel: string, ...args: unknown[]) {
    const contents = window?.webContents
    if (contents && !contents.isDestroyed()) contents.send(`workbench:${channel}`, ...args)
  }
  const appearance = () => {
    const value = settings.current.appearance
    const record = value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
    return {
      fontFamily: typeof record.fontFamily === "string" ? record.fontFamily : "",
      monoFontFamily: typeof record.monoFontFamily === "string" ? record.monoFontFamily : "",
    }
  }
  const profileName = () => {
    const value = settings.current.profile
    const name = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>).name : ""
    return typeof name === "string" ? name : ""
  }
  const themeName = () => {
    const value = settings.current.theme
    return value === "light" || value === "dark" || value === "system" ? value : undefined
  }
  handle("getState", () => ({
    workspaces: tasks.listWorkspaces(), tasks: tasks.list(), providers: providers.list(),
    user: profileName() || userInfo().username,
    appearance: appearance(),
    theme: themeName() ?? "system",
  }))
  handle("saveProfile", async (value) => {
    if (typeof value !== "string") throw new Error("无效的用户名")
    const name = value.trim()
    if (name.length > 40) throw new Error("用户名最多 40 个字符")
    await settings.update((current) => ({ ...current, profile: { name } }))
    return { user: name || userInfo().username }
  })
  handle("saveAppearance", async (value) => {
    const input = value && typeof value === "object" ? value as Record<string, unknown> : {}
    const clean = (field: unknown) => typeof field === "string" ? field.trim().slice(0, 200) : ""
    const next = {
      fontFamily: clean(input.fontFamily),
      monoFontFamily: clean(input.monoFontFamily),
    }
    await settings.update((current) => ({ ...current, appearance: next }))
    return next
  })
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
  handle("forkTask", (id, entryId) => tasks.fork(text(id), text(entryId)))
  handle("deleteTask", (id) => tasks.delete(text(id)))
  handle("removeWorkspace", (path) => tasks.removeWorkspace(text(path)))
  handle("renameTask", (id, title) => {
    if (typeof title !== "string") throw new Error("无效的会话名称")
    return tasks.rename(text(id), title)
  })
  handle("getTask", (id) => tasks.get(text(id)))
  handle("getTaskQuestions", (id) => tasks.getQuestions(text(id)))
  handle("consumeFocusRequest", () => {
    const taskId = pendingFocus
    pendingFocus = null
    return taskId
  })
  handle("getTaskHistory", (id, before) => tasks.getHistory(text(id), text(before)))
  handle("getChangeDiff", (id, changesId, fileId) => tasks.getChangeDiff(text(id), text(changesId), text(fileId)))
  handle("searchTaskFiles", (id, query) => tasks.searchFiles(text(id), query))
  handle("saveTaskAttachment", (id, name, data) => tasks.saveAttachment(text(id), name, data))
  handle("setTaskModel", (id, model) => tasks.setModel(text(id), parseModelRef(model)))
  handle("setTaskAutoApprove", (id, enabled) => {
    if (typeof enabled !== "boolean") throw new Error("无效的自动批准设置")
    return tasks.setAutoApprove(text(id), enabled)
  })
  handle("compactTask", (id) => tasks.compact(text(id)))
  handle("runTask", (id, prompt) => tasks.start(text(id), text(prompt)))
  handle("cancelTask", (id) => tasks.cancel(text(id)))
  handle("steerTask", (id, prompt, mode) => {
    if (mode !== "steer" && mode !== "followUp") throw new Error("无效的插入方式")
    return tasks.steer(text(id), text(prompt), mode)
  })
  handle("removeQueuedTask", (id, mode, content) => {
    if (mode !== "steer" && mode !== "followUp") throw new Error("无效的插入方式")
    return tasks.removeQueued(text(id), mode, textValue(content))
  })
  handle("replyToApproval", (id, approvalId, approved) => {
    if (typeof approved !== "boolean") throw new Error("无效的审批结果")
    tasks.reply(text(id), text(approvalId), approved)
  })

  handle("listSkills", () => listSkills())
  handle("getAppInfo", () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  }))
  handle("getMcp", () => readMcp(storage))
  handle("revealMcp", async () => {
    const path = mcpConfigFile(storage)
    // A missing file is created by the first merge; show the folder so the path is still findable.
    if (existsSync(path)) shell.showItemInFolder(path)
    else await shell.openPath(dirname(path))
  })
  handle("previewMcp", (text) => {
    if (typeof text !== "string") throw new Error("无效的配置")
    return previewMcp(storage, text)
  })
  handle("mergeMcp", async (text) => {
    if (typeof text !== "string") throw new Error("无效的配置")
    const saved = await mergeMcp(storage, text)
    void tasks.reloadIdleSessions()
    return saved
  })
  handle("getAgentPrompt", () => readAgentPrompt(storage, settings))
  handle("revealAgentPrompt", async () => {
    const path = agentPromptFile(storage)
    // The file only exists after the first save; show the folder instead so the path is still findable.
    if (existsSync(path)) shell.showItemInFolder(path)
    else {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      await shell.openPath(dirname(path))
    }
  })
  handle("saveAgentPrompt", async (value) => {
    const saved = await saveAgentPrompt(storage, settings, value as SaveAgentPromptInput)
    // Sessions cache their system prompt, so idle ones are rebuilt on the next message.
    void tasks.reloadIdleSessions()
    return saved
  })

  /** Picked by `pickBackup`, applied by `applyBackup`: the file itself never crosses the IPC bridge. */
  let pendingImport: { path: string; payload: BackupPayload } | null = null

  handle("exportBackup", async (includeKeys) => {
    if (typeof includeKeys !== "boolean") throw new Error("无效的导出选项")
    const desktop = window
    if (!desktop) return null
    const payload = buildBackup({
      theme: themeName(),
      appearance: appearance(),
      profile: profileName(),
      providers: providers.forBackup(includeKeys),
    })
    const name = `akoder-backup-${new Date().toISOString().slice(0, 10)}.json`
    const selection = await dialog.showSaveDialog(desktop, {
      title: "导出设置", defaultPath: name, filters: [{ name: "JSON", extensions: ["json"] }],
    })
    if (selection.canceled || !selection.filePath) return null
    // 0600: with keys included this file is a secret.
    await writeFile(selection.filePath, JSON.stringify(payload, null, 2) + "\n", { mode: 0o600 })
    return selection.filePath
  })

  handle("pickBackup", async () => {
    const desktop = window
    if (!desktop) return null
    const selection = await dialog.showOpenDialog(desktop, {
      title: "选择备份文件", properties: ["openFile"], filters: [{ name: "JSON", extensions: ["json"] }],
    })
    const path = selection.filePaths[0]
    if (selection.canceled || !path) return null
    pendingImport = { path, payload: parseBackup(await readFile(path, "utf8")) }
    return summarizeBackup(path, pendingImport.payload)
  })

  handle("applyBackup", async () => {
    if (!pendingImport) throw new Error("请先选择备份文件")
    const { path, payload } = pendingImport
    pendingImport = null
    await providers.replace(payload.providers)
    await settings.update((current) => ({
      ...current,
      ...(payload.theme && { theme: payload.theme }),
      ...(payload.appearance && { appearance: payload.appearance }),
      ...(payload.profile !== undefined && { profile: { name: payload.profile } }),
    }))
    if (payload.theme) {
      nativeTheme.themeSource = payload.theme
      window?.setBackgroundColor(background[nativeTheme.shouldUseDarkColors ? "dark" : "light"])
    }
    // Sessions cache providers, tools and the system prompt, so idle ones are rebuilt.
    void tasks.reloadIdleSessions()
    return summarizeBackup(path, payload)
  })
  handle("saveProvider", (value) => providers.save(value))
  handle("deleteProvider", (id) => providers.delete(text(id)))
  handle("setTheme", async (value) => {
    if (value !== "light" && value !== "dark" && value !== "system") throw new Error("无效的主题")
    nativeTheme.themeSource = value
    window?.setBackgroundColor(background[nativeTheme.shouldUseDarkColors ? "dark" : "light"])
    await settings.update((current) => ({ ...current, theme: value }))
  })

  handle("startTerminal", (id, cwd, cols, rows) => {
    openTerminal(text(id), text(cwd), size(cols) || 80, size(rows) || 24, {
      data: (terminalId, chunk) => send("terminalData", terminalId, chunk),
      exit: (terminalId) => send("terminalExit", terminalId),
    })
  })
  handle("writeTerminal", (id, data) => {
    if (typeof data !== "string") throw new Error("无效的终端输入")
    writeTerminal(text(id), data)
  })
  // A hidden terminal reports its next real size on show, so a 0 falls back instead of erroring.
  handle("resizeTerminal", (id, cols, rows) => resizeTerminal(text(id), size(cols) || 80, size(rows) || 24))
  handle("closeTerminal", (id) => closeTerminal(text(id)))

  app.once("before-quit", (event) => {
    event.preventDefault()
    closeTerminals()
    void tasks.close().finally(() => app.quit())
  })

  installMenu()
  await openWindow()
  app.on("activate", () => {
    if (!window) void openWindow().catch(showStartupError)
  })
}

/** Bring a session into view, reopening the window when it was closed. */
async function focusTask(taskId: string) {
  pendingFocus = taskId
  const desktop = window && !window.isDestroyed() ? window : await openWindow().catch(() => undefined)
  if (!desktop) return
  if (desktop.isMinimized()) desktop.restore()
  desktop.show()
  desktop.focus()
  if (!desktop.webContents.isDestroyed()) desktop.webContents.send("workbench:focusTask", taskId)
}

/**
 * `akoder://task/<id>`, opened by a Vibe Island jump rule. macOS delivers it before the window
 * exists on a cold start, so the task waits in `pendingFocus` until the renderer asks for it.
 */
function handleOpenUrl(value: string) {
  const taskId = taskIdFromUrl(value)
  if (!taskId) return
  const desktop = window
  if (!desktop || desktop.isDestroyed()) {
    pendingFocus = taskId
    return
  }
  void focusTask(taskId)
}

/**
 * The default menu carries the standard clipboard accelerators; without it ⌘C/⌘V can be dead in
 * some inputs. No app-specific shortcuts here: the renderer owns its own.
 */
function installMenu() {
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === "darwin" ? [{ role: "appMenu" } as MenuItemConstructorOptions] : []),
    { role: "editMenu" },
    // A packed build has no terminal, so reload and devtools only help while developing.
    ...(app.isPackaged ? [] : [{ label: "开发", submenu: [{ role: "reload" }, { role: "toggleDevTools" }] }] as MenuItemConstructorOptions[]),
    { role: "windowMenu" },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function showStartupError(error: unknown) {
  // Packaged builds have no terminal, so the message must reach a log as well as the dialog.
  console.error("Akoder 无法启动", error)
  dialog.showErrorBox("Akoder 无法启动", error instanceof Error ? error.message : String(error))
  app.quit()
}

if (app.isPackaged) app.setAsDefaultProtocolClient("akoder")
app.on("open-url", (event, url) => {
  event.preventDefault()
  handleOpenUrl(url)
})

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
