import type { OpenAICompletionsCompat } from "@earendil-works/pi-ai"

export const providerApis = ["openai-completions", "openai-responses", "anthropic-messages"] as const

export type ProviderApi = (typeof providerApis)[number]

export type ModelCompat = Pick<OpenAICompletionsCompat,
  "maxTokensField" | "supportsStore" | "supportsReasoningEffort" | "requiresReasoningContentOnAssistantMessages" | "thinkingFormat">

export interface ProviderModel {
  id: string
  name: string
  contextWindow?: number
  maxTokens?: number
  reasoning?: boolean
  compat?: ModelCompat
}

export const clientPresets = ["default", "codex"] as const

export type ClientPreset = (typeof clientPresets)[number]

/** What a request claims about the app that sends it. Relays that only accept the Codex CLI need this. */
export interface ProviderClient {
  preset: ClientPreset
  /** Overrides the preset's User-Agent; only valid for `codex`. */
  userAgent?: string
}

/** The User-Agent the Codex CLI sends; relays usually match the `codex_cli_rs/` prefix. */
export const codexUserAgent = "codex_cli_rs/0.50.0"

export interface ProviderConfig {
  id: string
  name: string
  baseUrl: string
  /** Homepage; the settings list opens it in the browser. */
  website?: string
  api: ProviderApi
  models: ProviderModel[]
  client?: ProviderClient
}

export interface ProviderView extends ProviderConfig {
  configured: boolean
}

export type SaveProviderInput = Omit<ProviderConfig, "id"> & { id?: string; apiKey?: string }

export interface ModelRef {
  providerId: string
  modelId: string
}
