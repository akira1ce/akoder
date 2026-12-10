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

export interface ProviderConfig {
  id: string
  name: string
  baseUrl: string
  api: ProviderApi
  models: ProviderModel[]
}

export interface ProviderView extends ProviderConfig {
  configured: boolean
}

export type SaveProviderInput = Omit<ProviderConfig, "id"> & { id?: string; apiKey?: string }

export interface ModelRef {
  providerId: string
  modelId: string
}
