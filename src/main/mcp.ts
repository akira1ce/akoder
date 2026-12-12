import { randomUUID } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import type { LoadedMcpConfig, McpExposure, McpServerConfig, McpServerEntry } from "@earendil-works/pi-coding-agent"
import type { McpImportPreview, McpServerView, McpView } from "../shared/workbench.ts"

/** One config file for the whole app; project `.pi/mcp.json` is never read. */
export function mcpConfigFile(storage: string) {
  return join(storage, "mcp.json")
}

const namePattern = /^[A-Za-z0-9_-]+$/u
const exposures: readonly McpExposure[] = ["codemode", "deferred", "direct", "hidden"]
const transports = ["stdio", "http", "streamable-http"] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function readEntry(name: string, value: unknown, source: string, errors: string[]): McpServerEntry | undefined {
  if (!namePattern.test(name)) {
    errors.push(`服务器名 “${name}” 无效：只能用字母、数字、_ 和 -`)
    return undefined
  }
  if (!isRecord(value)) {
    errors.push(`服务器 “${name}” 必须是对象`)
    return undefined
  }
  const config = value as unknown as McpServerConfig
  if (config.type !== undefined && !transports.includes(config.type as (typeof transports)[number])) {
    errors.push(`服务器 “${name}” 的 type 无效：${String(config.type)}`)
    return undefined
  }
  if (config.exposure !== undefined && !exposures.includes(config.exposure)) {
    errors.push(`服务器 “${name}” 的 exposure 无效：${String(config.exposure)}`)
    return undefined
  }
  const enabled = config.enabled !== false
  const transport = value as { command?: unknown; url?: unknown }
  if (enabled && typeof transport.command !== "string" && typeof transport.url !== "string") {
    errors.push(`服务器 “${name}” 需要 command（stdio）或 url（HTTP）`)
    return undefined
  }
  return { name, config: { ...config, exposure: config.exposure ?? "direct" }, source, scope: "global" }
}

function toView(entry: McpServerEntry): McpServerView {
  // `McpServerConfig` is a union: stdio carries `command`, HTTP carries `url`.
  const transport = entry.config as { command?: string; url?: string }
  return {
    name: entry.name,
    kind: transport.command ? "stdio" : "http",
    target: transport.command ?? transport.url ?? "",
    enabled: entry.config.enabled !== false,
    exposure: entry.config.exposure ?? "direct",
    ...(entry.config.description && { description: entry.config.description }),
  }
}

/**
 * Parses `mcp.json` into what the MCP extension expects. Servers without an explicit `exposure`
 * become `direct`: the app does not run the codemode tool, so `codemode` exposure would leave the
 * model with no way to call them.
 */
export function parseMcpConfig(text: string, source: string): { config: LoadedMcpConfig; errors: string[] } {
  const errors: string[] = []
  const servers: McpServerEntry[] = []
  const fail = (message: string) => ({ config: { servers: [], errors: [...errors, message] }, errors: [...errors, message] })

  let parsed: unknown
  try {
    parsed = JSON.parse(text || "{}")
  } catch {
    return fail("不是合法的 JSON")
  }
  if (!isRecord(parsed)) return fail("顶层必须是对象")
  const declared = parsed.mcpServers ?? {}
  if (!isRecord(declared)) return fail("mcpServers 必须是对象")

  for (const [name, value] of Object.entries(declared)) {
    const entry = readEntry(name, value, source, errors)
    if (entry) servers.push(entry)
  }

  return { config: { servers, errors }, errors }
}

export async function readMcp(storage: string): Promise<McpView> {
  const path = mcpConfigFile(storage)
  const text = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return ""
    throw error
  })
  const { config, errors } = parseMcpConfig(text, path)
  return { path, exists: existsSync(path), text, servers: config.servers.map(toView), errors }
}

export async function saveMcp(storage: string, text: string): Promise<McpView> {
  const path = mcpConfigFile(storage)
  // Invalid JSON is rejected before writing: an unparseable file would silently disable every server.
  try {
    JSON.parse(text || "{}")
  } catch (cause) {
    throw new Error("mcp.json 不是合法的 JSON，未保存", { cause })
  }
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, text.endsWith("\n") ? text : `${text}\n`, { flag: "wx", mode: 0o600 })
    await rename(temporary, path)
  } catch (cause) {
    await rm(temporary, { force: true })
    throw cause
  }
  return readMcp(storage)
}

/**
 * Reads pasted configuration. The usual shape is `{"mcpServers": {...}}`, but VS Code writes
 * `{"servers": {...}}` and a bare `{"name": {...}}` map shows up too, so all three are accepted.
 */
export function parseMcpImport(text: string): { servers: { name: string; raw: Record<string, unknown> }[]; errors: string[] } {
  const errors: string[] = []
  let parsed: unknown
  try {
    parsed = JSON.parse(text.trim() || "{}")
  } catch {
    return { servers: [], errors: ["不是合法的 JSON"] }
  }
  if (!isRecord(parsed)) return { servers: [], errors: ["顶层必须是对象"] }
  if (typeof parsed.command === "string" || typeof parsed.url === "string") {
    return { servers: [], errors: ["请把服务器放进 mcpServers 下，用名字作键"] }
  }
  const declared = parsed.mcpServers ?? parsed.servers ?? parsed
  if (!isRecord(declared)) return { servers: [], errors: ["mcpServers 必须是对象"] }

  const servers: { name: string; raw: Record<string, unknown> }[] = []
  for (const [name, value] of Object.entries(declared)) {
    if (!readEntry(name, value, "粘贴", errors)) continue
    servers.push({ name, raw: value as Record<string, unknown> })
  }
  if (servers.length === 0 && errors.length === 0) errors.push("没有解析到服务器")
  return { servers, errors }
}

/** What a paste would add, without writing anything. */
export async function previewMcp(storage: string, text: string): Promise<McpImportPreview> {
  const { servers, errors } = parseMcpImport(text)
  const existing = new Set((await readMcp(storage)).servers.map((server) => server.name))
  return {
    servers: servers.map(({ name, raw }) => toView({ name, config: raw as unknown as McpServerConfig, source: "粘贴", scope: "global" })),
    errors,
    conflicts: servers.map((server) => server.name).filter((name) => existing.has(name)),
  }
}

/**
 * Adds the pasted servers to `mcp.json`, keeping everything already there. Names that are already
 * configured stop the whole import: silently replacing a server would drop its `env` and headers.
 */
export async function mergeMcp(storage: string, text: string): Promise<McpView> {
  const { servers, errors } = parseMcpImport(text)
  if (errors.length) throw new Error(errors.join("；"))

  const path = mcpConfigFile(storage)
  const existing = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "{}"
    throw error
  })
  let current: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(existing || "{}")
    if (!isRecord(parsed)) throw new Error("not an object")
    current = parsed
  } catch {
    throw new Error("现有的 mcp.json 不是合法 JSON，请先修好再合并")
  }
  const declared = isRecord(current.mcpServers) ? current.mcpServers : {}
  const conflicts = servers.map((server) => server.name).filter((name) => name in declared)
  if (conflicts.length) throw new Error(`已存在：${conflicts.join("、")}`)

  const merged = {
    ...current,
    mcpServers: { ...declared, ...Object.fromEntries(servers.map((server) => [server.name, server.raw])) },
  }
  return saveMcp(storage, JSON.stringify(merged, null, 2))
}

/** Reads the file for one session; a missing or broken file just means no servers. */
export function mcpConfigForSession(storage: string): LoadedMcpConfig {
  const path = mcpConfigFile(storage)
  let text = ""
  try {
    // Synchronous on purpose: `loadConfig` is called while the session is being built.
    text = readFileSync(path, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return { servers: [], errors: [`无法读取 ${path}`] }
  }
  return parseMcpConfig(text, path).config
}
