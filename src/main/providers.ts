import { randomUUID } from "node:crypto"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { InMemoryCredentialStore, InMemoryModelsStore } from "@earendil-works/pi-ai"
import { getApiProvider } from "@earendil-works/pi-ai/compat"
import { ModelRuntime } from "@earendil-works/pi-coding-agent"
import { providerApis, type ModelRef, type ProviderConfig, type ProviderView } from "../shared/providers.ts"

type SecretStorage = {
  isEncryptionAvailable(): boolean
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}

type StoredProvider = ProviderConfig & { encryptedApiKey?: string }
type RegisteredProvider = { config: StoredProvider; runtime: ModelRuntime | null }

export const legacyDeepSeekModel: ModelRef = { providerId: "deepseek", modelId: "deepseek-flash" }
const deepSeekBaseUrl = "https://api.deepseek.com"
const modelDefaults = {
  input: ["text"] as ["text"],
  reasoning: false,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 32768,
  maxTokens: 4096,
}

function record(value: unknown, error: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(error)
  return value as Record<string, unknown>
}

function text(value: unknown, message: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(message)
  return value.trim()
}

function modelId(value: unknown): string {
  const id = text(value, "请输入模型 ID")
  if (/\s/u.test(id) || id.length > 256) throw new Error("模型 ID 格式无效")
  return id
}

export function parseModelRef(value: unknown): ModelRef {
  const model = record(value, "无效的模型选择")
  return { providerId: text(model.providerId, "无效的供应商 ID"), modelId: modelId(model.modelId) }
}

function parseProvider(value: Record<string, unknown>, id: string): ProviderConfig {
  const name = text(value.name, "请输入供应商名称")
  const api = providerApis.find((item) => item === value.api)
  if (!api) throw new Error("不支持此接口格式")

  const url = URL.parse(text(value.baseUrl, "请输入 Base URL"))
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Base URL 必须是无账号、密码、查询参数和片段的 HTTP 或 HTTPS 地址")
  }
  const baseUrl = url.origin + url.pathname.replace(/\/+$/, "")

  if (!Array.isArray(value.models) || !value.models.length) throw new Error("至少添加一个模型")
  const models = value.models.map((item) => {
    const model = record(item, "无效的模型配置")
    const id = modelId(model.id)
    if (model.name !== undefined && typeof model.name !== "string") throw new Error("无效的模型名称")
    return { id, name: model.name?.trim() || id }
  })
  if (new Set(models.map((item) => item.id)).size !== models.length) throw new Error("供应商内的模型 ID 不能重复")
  return { id, name, baseUrl, api, models }
}

function parseKey(value: unknown): string {
  const key = text(value, "请输入 API Key")
  if (/\s/u.test(key) || key.length > 2048) throw new Error("API Key 格式无效")
  return key
}

function encrypt(key: string, baseUrl: string, secrets: SecretStorage): string {
  return secrets.encryptString(JSON.stringify({ origin: new URL(baseUrl).origin, key })).toString("base64")
}

function decrypt(config: StoredProvider, secrets: SecretStorage): string | null {
  if (!config.encryptedApiKey || !secrets.isEncryptionAvailable()) return null
  try {
    const { origin, key } = JSON.parse(secrets.decryptString(Buffer.from(config.encryptedApiKey, "base64")))
    return origin === new URL(config.baseUrl).origin ? parseKey(key) : null
  } catch {
    return null
  }
}

async function register(config: StoredProvider, key: string | null): Promise<RegisteredProvider> {
  if (!key) return { config, runtime: null }

  const api = getApiProvider(config.api)
  if (!api) throw new Error("无法加载此接口格式")
  const url = new URL(config.baseUrl)
  const baseUrl = config.api === "anthropic-messages" ? url.origin + url.pathname.replace(/\/v1$|\/$/, "") : config.baseUrl
  const runtime = await ModelRuntime.create({
    credentials: new InMemoryCredentialStore(),
    modelsStore: new InMemoryModelsStore(),
    modelsPath: null,
    refreshOnCreate: false,
  })
  runtime.registerProvider(config.id, {
    name: config.name,
    baseUrl,
    api: config.api,
    streamSimple: (model, context, options) => api.streamSimple(model, context, {
      ...options,
      fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
    }),
    models: config.models.map((item) => {
      const suffix = item.id.slice(item.id.lastIndexOf("/") + 1).toLowerCase()
      const deepSeek = config.api === "openai-completions" && suffix.startsWith("deepseek-")
      const known = deepSeek ? runtime.getModel("deepseek", suffix) : undefined
      const defaults = config.baseUrl === deepSeekBaseUrl && known ? known : modelDefaults
      return {
        ...defaults, ...item, api: config.api, baseUrl,
        ...(known && { reasoning: known.reasoning, thinkingLevelMap: known.thinkingLevelMap, compat: known.compat }),
        ...(!known && deepSeek && { compat: { supportsStore: false, maxTokensField: "max_tokens" as const } }),
      }
    }),
  })
  await runtime.setRuntimeApiKey(config.id, key)
  return { config, runtime }
}

function view(entry: RegisteredProvider): ProviderView {
  const { encryptedApiKey: _key, ...config } = entry.config
  return { ...config, configured: entry.runtime !== null }
}

async function readOptional(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file)
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause
    return null
  }
}

export class Providers {
  private readonly file: string
  private readonly secrets: SecretStorage
  private entries: RegisteredProvider[]
  private saving = false

  private constructor(file: string, secrets: SecretStorage, entries: RegisteredProvider[]) {
    this.file = file
    this.secrets = secrets
    this.entries = entries
  }

  static async open(storage: string, secrets: SecretStorage) {
    const file = join(storage, "settings.json")
    const stored = await readOptional(file)
    if (stored) {
      let configs: StoredProvider[]
      try {
        const settings = record(JSON.parse(stored.toString("utf8")), "无效的设置")
        if (!Array.isArray(settings.providers)) throw new Error("无效的供应商列表")
        configs = settings.providers.map((item) => {
          const entry = record(item, "无效的供应商")
          const id = text(entry.id, "无效的供应商 ID")
          if (!/^(?:deepseek|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.test(id)) {
            throw new Error("无效的供应商 ID")
          }
          if (entry.encryptedApiKey !== undefined && typeof entry.encryptedApiKey !== "string") {
            throw new Error("无效的加密密钥")
          }
          return { ...parseProvider(entry, id), encryptedApiKey: entry.encryptedApiKey }
        })
        if (new Set(configs.map((item) => item.id)).size !== configs.length) throw new Error("供应商 ID 重复")
      } catch (cause) {
        throw new Error("无法读取模型供应商设置（settings.json）", { cause })
      }
      const entries = await Promise.all(configs.map((config) => register(config, decrypt(config, secrets))))
      return new Providers(file, secrets, entries)
    }

    const legacyKey = await readOptional(join(storage, "deepseek.key"))
    if (!legacyKey) return new Providers(file, secrets, [])
    const config: StoredProvider = {
      id: legacyDeepSeekModel.providerId,
      name: "DeepSeek",
      baseUrl: deepSeekBaseUrl,
      api: "openai-completions",
      models: [{ id: legacyDeepSeekModel.modelId, name: "DeepSeek Flash" }],
    }
    let key: string | null = null
    if (secrets.isEncryptionAvailable()) {
      try {
        key = parseKey(secrets.decryptString(legacyKey))
      } catch {
        // A key copied from another account needs to be entered again.
      }
    }
    if (key) config.encryptedApiKey = encrypt(key, config.baseUrl, secrets)
    const entries = [await register(config, key)]
    const providers = new Providers(file, secrets, entries)
    await providers.persist(entries)
    return providers
  }

  list(): ProviderView[] {
    return this.entries.map(view)
  }

  defaultModel(): ModelRef | null {
    const provider = this.entries.find((item) => item.runtime)?.config
    return provider ? { providerId: provider.id, modelId: provider.models[0].id } : null
  }

  getModel(ref: ModelRef) {
    const runtime = this.entries.find((item) => item.config.id === ref.providerId)?.runtime
    const model = runtime?.getModel(ref.providerId, ref.modelId)
    return runtime && model ? { runtime, model } : undefined
  }

  async save(value: unknown): Promise<ProviderView> {
    if (this.saving) throw new Error("正在保存供应商")
    const input = record(value, "无效的供应商配置")
    const previous = input.id === undefined ? undefined : this.entries.find((item) => item.config.id === input.id)
    if (input.id !== undefined && !previous) throw new Error("找不到这个供应商")

    const config: StoredProvider = parseProvider(input, previous?.config.id ?? randomUUID())
    const name = config.name.normalize().toLowerCase()
    if (this.entries.some(({ config: item }) => item.id !== config.id && item.name.normalize().toLowerCase() === name)) {
      throw new Error("供应商名称已存在")
    }
    const providedKey = input.apiKey === undefined || input.apiKey === "" ? null : parseKey(input.apiKey)
    const current = previous?.config
    const sameOrigin = current && new URL(current.baseUrl).origin === new URL(config.baseUrl).origin
    const key = providedKey ?? (sameOrigin ? decrypt(current, this.secrets) : null)
    if (!key) throw new Error(current && !sameOrigin ? "更改服务器地址后，请重新输入 API Key" : "请输入 API Key")
    if (!this.secrets.isEncryptionAvailable()) throw new Error("系统密钥存储不可用")
    config.encryptedApiKey = providedKey ? encrypt(providedKey, config.baseUrl, this.secrets) : current?.encryptedApiKey

    this.saving = true
    try {
      const entry = await register(config, key)
      const entries = previous ? this.entries.map((item) => item === previous ? entry : item) : [...this.entries, entry]
      await this.persist(entries)
      this.entries = entries
      return view(entry)
    } finally {
      this.saving = false
    }
  }

  async delete(id: string): Promise<void> {
    if (this.saving) throw new Error("正在保存供应商")
    const entries = this.entries.filter((item) => item.config.id !== id)
    if (entries.length === this.entries.length) return

    this.saving = true
    try {
      await this.persist(entries)
      this.entries = entries
    } finally {
      this.saving = false
    }
  }

  private async persist(entries: RegisteredProvider[]) {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    const temporary = `${this.file}.${randomUUID()}.tmp`
    try {
      const settings = { providers: entries.map((item) => item.config) }
      await writeFile(temporary, JSON.stringify(settings, null, 2) + "\n", { flag: "wx", mode: 0o600 })
      await rename(temporary, this.file)
    } catch (cause) {
      await rm(temporary, { force: true })
      throw cause
    }
  }
}
