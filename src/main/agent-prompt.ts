import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import type { AgentPrompt, SaveAgentPromptInput } from "../shared/workbench.ts"
import type { Settings } from "./settings.ts"

/** The instructions file lives where Pi looks for an agent-level `AGENTS.md`. */
export function agentPromptFile(storage: string) {
  return join(storage, "pi", "AGENTS.md")
}

const limits = { name: 80, description: 200, content: 64 * 1024 }

function text(value: unknown, limit: number, message: string) {
  if (typeof value !== "string") throw new Error(message)
  const trimmed = value.trim()
  if (trimmed.length > limit) throw new Error(`${message}（最多 ${limit} 个字符）`)
  return trimmed
}

function meta(settings: Settings) {
  const agent = settings.current.agent
  const value = agent && typeof agent === "object" && !Array.isArray(agent) ? agent as Record<string, unknown> : {}
  return {
    name: typeof value.name === "string" ? value.name : "",
    description: typeof value.description === "string" ? value.description : "",
  }
}

export async function readAgentPrompt(storage: string, settings: Settings): Promise<AgentPrompt> {
  const file = agentPromptFile(storage)
  const content = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return ""
    throw error
  })
  return { ...meta(settings), content, path: file }
}

export async function saveAgentPrompt(
  storage: string, settings: Settings, input: SaveAgentPromptInput,
): Promise<AgentPrompt> {
  const name = text(input.name, limits.name, "请填写名称")
  if (!name) throw new Error("请填写名称")
  const description = text(input.description ?? "", limits.description, "说明太长")
  const content = typeof input.content === "string" ? input.content : ""

  const file = agentPromptFile(storage)
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, content, { flag: "wx", mode: 0o600 })
    await rename(temporary, file)
  } catch (cause) {
    await rm(temporary, { force: true })
    throw cause
  }
  await settings.update((current) => ({ ...current, agent: { name, description } }))
  return { name, description, content, path: file }
}
