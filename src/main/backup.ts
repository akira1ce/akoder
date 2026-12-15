import type { ProviderConfig } from "../shared/providers.ts"
import type { BackupSummary, Theme, WorkbenchAppearance } from "../shared/workbench.ts"

export const backupFormat = "akoder-backup"
export const backupVersion = 1

/** A provider as it travels in a backup: its stored config plus, when the user allows it, the key. */
export interface BackupProvider extends ProviderConfig {
  apiKey?: string
}

export interface BackupPayload {
  format: typeof backupFormat
  version: typeof backupVersion
  exportedAt: string
  theme?: Theme
  appearance?: WorkbenchAppearance
  profile?: string
  providers: BackupProvider[]
}

export interface BackupInput {
  theme?: Theme
  appearance?: WorkbenchAppearance
  profile?: string
  providers: readonly BackupProvider[]
}

export function buildBackup(input: BackupInput): BackupPayload {
  return {
    format: backupFormat,
    version: backupVersion,
    exportedAt: new Date().toISOString(),
    ...(input.theme && { theme: input.theme }),
    ...(input.appearance && { appearance: input.appearance }),
    ...(input.profile && { profile: input.profile }),
    providers: input.providers.map((provider) => ({ ...provider })),
  }
}

function record(value: unknown, message: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(message)
  return value as Record<string, unknown>
}

function text(value: unknown, message: string, limit: number) {
  if (typeof value !== "string") throw new Error(message)
  if (value.length > limit) throw new Error(message)
  return value
}

/** Validated loosely: provider fields are checked by `Providers.replace`, the rest by the shape here. */
export function parseBackup(input: string): BackupPayload {
  let value: unknown
  try {
    value = JSON.parse(input)
  } catch {
    throw new Error("备份文件不是合法的 JSON")
  }
  const payload = record(value, "备份文件内容无效")
  if (payload.format !== backupFormat) throw new Error("这不是 Akoder 的备份文件")
  if (payload.version !== backupVersion) throw new Error(`不支持的备份版本：${String(payload.version)}`)
  if (!Array.isArray(payload.providers)) throw new Error("备份缺少模型供应商列表")
  for (const provider of payload.providers) {
    const entry = record(provider, "备份里的供应商配置无效")
    if (entry.apiKey !== undefined) text(entry.apiKey, "备份里的 API Key 无效", 2048)
  }

  const theme = payload.theme
  if (theme !== undefined && theme !== "light" && theme !== "dark" && theme !== "system") throw new Error("备份里的主题无效")
  const appearance = payload.appearance === undefined ? undefined : record(payload.appearance, "备份里的外观设置无效")
  const profile = payload.profile === undefined ? undefined : text(payload.profile, "备份里的用户名无效", 40)

  return {
    format: backupFormat,
    version: backupVersion,
    exportedAt: typeof payload.exportedAt === "string" ? payload.exportedAt : "",
    ...(theme !== undefined && { theme }),
    ...(appearance && {
      appearance: {
        fontFamily: typeof appearance.fontFamily === "string" ? appearance.fontFamily : "",
        monoFontFamily: typeof appearance.monoFontFamily === "string" ? appearance.monoFontFamily : "",
      },
    }),
    ...(profile !== undefined && { profile }),
    providers: payload.providers as BackupProvider[],
  }
}

/** What the import dialog shows before anything is written. */
export function summarizeBackup(path: string, payload: BackupPayload): BackupSummary {
  return {
    path,
    exportedAt: payload.exportedAt || null,
    providers: payload.providers.length,
    keys: payload.providers.filter((provider) => typeof provider.apiKey === "string" && provider.apiKey).length,
    appearance: payload.appearance !== undefined,
    theme: payload.theme !== undefined,
  }
}
