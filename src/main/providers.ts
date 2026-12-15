import { randomUUID } from "node:crypto"
import { InMemoryCredentialStore, InMemoryModelsStore } from "@earendil-works/pi-ai"
import { getApiProvider } from "@earendil-works/pi-ai/compat"
import { ModelRuntime } from "@earendil-works/pi-coding-agent"
import {
  clientPresets, codexUserAgent, providerApis, type ModelCompat, type ModelRef, type ProviderClient, type ProviderConfig, type ProviderModel, type ProviderView,
} from "../shared/providers.ts"
import type { Settings } from "./settings.ts"
import type { BackupProvider } from "./backup.ts"

type SecretStorage = {
  isEncryptionAvailable(): boolean
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}

type StoredProvider = ProviderConfig & { encryptedApiKey?: string }
type RegisteredProvider = { config: StoredProvider; runtime: ModelRuntime | null }

const providerUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/**
 * Limits for a model the catalog does not know. They are deliberately generous:
 * claiming less context than the endpoint really has compacts the session early,
 * and claiming a smaller output budget truncates answers.
 */
const modelDefaults = {
  input: ["text"] as ["text"],
  reasoning: false,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128000,
  maxTokens: 16384,
}

const compatValues = {
  maxTokensField: ["max_tokens", "max_completion_tokens"],
  supportsStore: [true, false],
  supportsReasoningEffort: [true, false],
  requiresReasoningContentOnAssistantMessages: [true, false],
  thinkingFormat: ["ant-ling", "baseten", "chat-template", "deepseek", "openai", "openrouter", "qwen", "qwen-chat-template", "string-thinking", "together", "zai"],
} satisfies { [Key in keyof Required<ModelCompat>]: readonly NonNullable<ModelCompat[Key]>[] }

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

function parseModel(value: unknown): ProviderModel {
  const input = record(value, "无效的模型配置")
  const id = modelId(input.id)
  if (input.name !== undefined && typeof input.name !== "string") throw new Error("无效的模型名称")
  const model: ProviderModel = { id, name: input.name?.trim() || id }

  for (const field of ["contextWindow", "maxTokens"] as const) {
    const value = input[field]
    if (value === undefined) continue
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
      throw new Error(`模型 ${field} 必须为正整数`)
    }
    model[field] = value
  }
  if ((model.maxTokens ?? modelDefaults.maxTokens) > (model.contextWindow ?? modelDefaults.contextWindow)) {
    throw new Error("模型 maxTokens 不能超过 contextWindow")
  }
  if (input.reasoning !== undefined) {
    if (typeof input.reasoning !== "boolean") throw new Error("模型 reasoning 必须为布尔值")
    model.reasoning = input.reasoning
  }
  if (input.compat !== undefined) {
    const compat = record(input.compat, "无效的模型兼容参数")
    for (const [field, value] of Object.entries(compat)) {
      const allowed = compatValues[field as keyof ModelCompat]
      if (!Object.hasOwn(compatValues, field) || !allowed.some((option) => option === value)) {
        throw new Error(`无效的模型兼容参数 ${field}`)
      }
    }
    model.compat = { ...compat }
  }
  return model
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
  const models = value.models.map(parseModel)
  if (new Set(models.map((item) => item.id)).size !== models.length) throw new Error("供应商内的模型 ID 不能重复")
  const client = parseClient(value.client)
  const website = parseWebsite(value.website)
  return { id, name, baseUrl, api, models, ...(website && { website }), ...(client && { client }) }
}

function parseClient(value: unknown): ProviderClient | undefined {
  if (value === undefined) return undefined
  const input = record(value, "无效的客户端身份")
  const preset = clientPresets.find((item) => item === input.preset)
  if (!preset) throw new Error("不支持的客户端身份")
  if (input.userAgent === undefined) return { preset }
  if (preset === "default") throw new Error("默认客户端不支持自定义 User-Agent")
  if (typeof input.userAgent !== "string") throw new Error("User-Agent 必须是字符串")
  const userAgent = input.userAgent.trim()
  if (!userAgent || userAgent.length > 256 || /[\r\n]/u.test(userAgent)) throw new Error("User-Agent 格式无效")
  return { preset, userAgent }
}

function parseWebsite(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== "string") throw new Error("官网地址必须是字符串")
  const website = value.trim()
  if (!website) return undefined
  const url = URL.parse(website)
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("官网地址必须是无账号、密码的 HTTP 或 HTTPS 地址")
  }
  return website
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

function runtimeProviderId(id: string): string {
  // Named IDs can collide with Pi's built-in provider IDs.
  return providerUuid.test(id) ? id : `akoder-${id}`
}

/** A model ID an endpoint serves is often one Pi already catalogues; reuse its limits. */
function catalogModel(runtime: ModelRuntime, baseUrl: string, id: string) {
  let fallback: ReturnType<ModelRuntime["getModel"]>
  const origin = new URL(baseUrl).origin
  for (const provider of runtime.getProviders()) {
    const model = runtime.getModel(provider.id, id)
    if (!model) continue
    try {
      if (model.baseUrl && new URL(model.baseUrl).origin === origin) return model
    } catch {
      // A catalog base URL without a usable origin is not a match, it is still a candidate.
    }
    fallback ??= model
  }
  return fallback
}

function modelConfig(runtime: ModelRuntime, config: StoredProvider, baseUrl: string, item: ProviderModel) {
  const { compat, ...explicit } = item
  const known = catalogModel(runtime, config.baseUrl, item.id)
  // Compat only applies to Chat Completions, and only when the catalog entry speaks the same API.
  const knownCompat = config.api === "openai-completions" && known?.api === config.api ? known.compat : undefined
  const inherited = known && {
    contextWindow: known.contextWindow,
    maxTokens: known.maxTokens,
    reasoning: known.reasoning,
    input: known.input,
    cost: known.cost,
    ...(knownCompat && { compat: knownCompat }),
  }
  return {
    ...modelDefaults,
    ...inherited,
    ...explicit,
    api: config.api,
    baseUrl,
    ...((compat || knownCompat) && { compat: { ...knownCompat, ...compat } }),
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
  const id = runtimeProviderId(config.id)
  // Only the User-Agent changes: pi's own attribution settings stay as they are.
  const userAgent = config.client?.preset === "codex" ? config.client.userAgent ?? codexUserAgent : undefined
  runtime.registerProvider(id, {
    name: config.name,
    baseUrl,
    api: config.api,
    streamSimple: (model, context, options) => api.streamSimple(model, context, {
      ...options,
      fetch: (input, init) => fetch(input, { ...init, redirect: "error" }),
      ...(userAgent && { identity: { ...options?.identity, userAgent: { custom: userAgent } } }),
    }),
    models: config.models.map((item) => modelConfig(runtime, config, baseUrl, item)),
  })
  await runtime.setRuntimeApiKey(id, key)
  return { config, runtime }
}

function view(entry: RegisteredProvider): ProviderView {
  const { encryptedApiKey: _key, ...config } = entry.config
  return { ...config, configured: entry.runtime !== null }
}

export class Providers {
  private readonly settings: Settings
  private readonly secrets: SecretStorage
  private entries: RegisteredProvider[]
  private saving = false

  private constructor(settings: Settings, secrets: SecretStorage, entries: RegisteredProvider[]) {
    this.settings = settings
    this.secrets = secrets
    this.entries = entries
  }

  static async open(settings: Settings, secrets: SecretStorage) {
    let configs: StoredProvider[]
    try {
      const { providers = [] } = settings.current
      if (!Array.isArray(providers)) throw new Error("无效的供应商列表")
      configs = providers.map((item) => {
        const entry = record(item, "无效的供应商")
        const id = text(entry.id, "无效的供应商 ID")
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) {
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
    return new Providers(settings, secrets, entries)
  }

  list(): ProviderView[] {
    return this.entries.map(view)
  }

  /** The only place a decrypted key leaves this class, and only when the user asks for it. */
  forBackup(includeKeys: boolean): BackupProvider[] {
    return this.entries.map(({ config }) => {
      const { encryptedApiKey: _encrypted, ...rest } = config
      const apiKey = includeKeys ? decrypt(config, this.secrets) : null
      return apiKey ? { ...rest, apiKey } : rest
    })
  }

  /** Replaces every provider with a backup's list; keys are re-encrypted for this machine. */
  async replace(value: unknown): Promise<ProviderView[]> {
    if (this.saving) throw new Error("正在保存供应商")
    if (!Array.isArray(value)) throw new Error("无效的供应商列表")
    const parsed: { config: StoredProvider; key: string | null }[] = []
    const names = new Set<string>()
    for (const item of value) {
      const entry = record(item, "无效的供应商")
      const id = text(entry.id, "无效的供应商 ID")
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("无效的供应商 ID")
      const config: StoredProvider = parseProvider(entry, id)
      const name = config.name.normalize().toLowerCase()
      if (names.has(name) || parsed.some((other) => other.config.id === config.id)) {
        throw new Error(`备份里的供应商重复：${config.name}`)
      }
      names.add(name)
      const key = typeof entry.apiKey === "string" && entry.apiKey ? parseKey(entry.apiKey) : null
      if (key) config.encryptedApiKey = encrypt(key, config.baseUrl, this.secrets)
      parsed.push({ config, key })
    }

    this.saving = true
    try {
      const entries = await Promise.all(parsed.map(({ config, key }) => register(config, key)))
      await this.persist(entries)
      this.entries = entries
      return entries.map(view)
    } finally {
      this.saving = false
    }
  }

  defaultModel(): ModelRef | null {
    const provider = this.entries.find((item) => item.runtime)?.config
    return provider ? { providerId: provider.id, modelId: provider.models[0].id } : null
  }

  getModel(ref: ModelRef) {
    const runtime = this.entries.find((item) => item.config.id === ref.providerId)?.runtime
    const model = runtime?.getModel(runtimeProviderId(ref.providerId), ref.modelId)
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

  private persist(entries: RegisteredProvider[]) {
    return this.settings.update((current) => ({ ...current, providers: entries.map((item) => item.config) }))
  }
}
