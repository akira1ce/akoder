import assert from "node:assert/strict"
import { test } from "node:test"
import { buildBackup, parseBackup, summarizeBackup } from "../src/main/backup.ts"

const provider = {
  id: "11111111-2222-3333-4444-555555555555",
  name: "Relay",
  baseUrl: "https://relay.example.com/v1",
  api: "openai-completions" as const,
  models: [{ id: "gpt-5", name: "GPT-5" }],
}

test("a backup round-trips providers, theme, fonts and the profile name", () => {
  const payload = buildBackup({
    theme: "dark",
    appearance: { fontFamily: "Inter", monoFontFamily: "" },
    profile: "akira",
    providers: [{ ...provider, apiKey: "sk-plain" }, { ...provider, id: "other", name: "Backup" }],
  })
  const parsed = parseBackup(JSON.stringify(payload))
  assert.equal(parsed.format, "akoder-backup")
  assert.equal(parsed.version, 1)
  assert.equal(parsed.theme, "dark")
  assert.deepEqual(parsed.appearance, { fontFamily: "Inter", monoFontFamily: "" })
  assert.equal(parsed.profile, "akira")
  assert.equal(parsed.providers[0].apiKey, "sk-plain")

  assert.deepEqual(summarizeBackup("backup.json", parsed), {
    path: "backup.json",
    exportedAt: payload.exportedAt,
    providers: 2,
    keys: 1,
    appearance: true,
    theme: true,
  })
})

test("an empty export carries no optional sections and no keys", () => {
  const payload = parseBackup(JSON.stringify(buildBackup({ providers: [{ ...provider }] })))
  assert.equal(payload.theme, undefined)
  assert.equal(payload.appearance, undefined)
  assert.equal(payload.profile, undefined)
  assert.deepEqual(summarizeBackup("empty.json", payload), {
    path: "empty.json",
    exportedAt: payload.exportedAt,
    providers: 1,
    keys: 0,
    appearance: false,
    theme: false,
  })
})

test("files that are not Akoder backups are refused with a readable reason", () => {
  assert.throws(() => parseBackup("{ not json"), /不是合法的 JSON/)
  assert.throws(() => parseBackup(JSON.stringify({ format: "other", version: 1 })), /不是 Akoder 的备份文件/)
  assert.throws(() => parseBackup(JSON.stringify({ format: "akoder-backup", version: 2, providers: [] })), /不支持的备份版本/)
  assert.throws(() => parseBackup(JSON.stringify({ format: "akoder-backup", version: 1 })), /缺少模型供应商列表/)
  assert.throws(() => parseBackup(JSON.stringify({
    format: "akoder-backup", version: 1, providers: [], theme: "neon",
  })), /主题无效/)
})
