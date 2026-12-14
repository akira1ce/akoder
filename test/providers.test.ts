import assert from "node:assert/strict"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { Providers } from "../src/main/providers.ts"
import { Settings } from "../src/main/settings.ts"
import type { SaveProviderInput } from "../src/shared/providers.ts"

const secrets = {
  isEncryptionAvailable: () => true,
  encryptString: (key: string) => Buffer.from(key).reverse(),
  decryptString: (blob: Buffer) => Buffer.from(blob).reverse().toString(),
}

const relay: SaveProviderInput = {
  name: "DeepSeek relay",
  baseUrl: "https://relay.example/ai/v1/",
  api: "openai-completions",
  apiKey: "example-api-key",
  models: [{ id: "vendor/deepseek-flash", name: "DeepSeek Flash" }, { id: "vendor/model:free", name: "" }],
}

async function storage(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "akoder-providers-"))
  t.after(() => rm(directory, { recursive: true, force: true }))
  return directory
}

async function openProviders(directory: string) {
  return Providers.open(await Settings.open(directory), secrets)
}

test("restores providers from a JSON array without exposing the API keys", async (t) => {
  const directory = await storage(t)
  const providers = await openProviders(directory)
  assert.deepEqual(providers.list(), [])
  const first = await providers.save(relay)
  const second = await providers.save({ ...relay, name: "Other relay" })
  const file = await readFile(join(directory, "settings.json"), "utf8")
  const saved = JSON.parse(file)
  assert.equal(saved.providers.length, 2)
  assert.equal(saved.providers[0].id, first.id)
  assert.ok(saved.providers[0].encryptedApiKey)
  assert.ok(!file.includes("example-api-key"))
  assert.notEqual(first.id, second.id)
  assert.deepEqual(first, {
    id: first.id, name: "DeepSeek relay", baseUrl: "https://relay.example/ai/v1",
    api: "openai-completions", configured: true,
    models: [{ id: "vendor/deepseek-flash", name: "DeepSeek Flash" }, { id: "vendor/model:free", name: "vendor/model:free" }],
  })
  const reopened = await openProviders(directory)
  assert.deepEqual(reopened.list(), [first, second])
  assert.deepEqual(reopened.defaultModel(), { providerId: first.id, modelId: "vendor/deepseek-flash" })
})

test("loads a named provider ID with its own SDK registration", async (t) => {
  const directory = await storage(t)
  const { apiKey, ...config } = relay
  const encryptedApiKey = secrets.encryptString(JSON.stringify({ origin: "https://relay.example", key: apiKey })).toString("base64")
  await writeFile(join(directory, "settings.json"), JSON.stringify({ providers: [{ ...config, id: "deepseek", encryptedApiKey }] }))

  const providers = await openProviders(directory)
  const ref = { providerId: "deepseek", modelId: "vendor/deepseek-flash" }
  assert.deepEqual(providers.defaultModel(), ref)
  const selection = providers.getModel(ref)
  assert.ok(selection)
  assert.equal(selection.model.baseUrl, "https://relay.example/ai/v1")
  assert.notEqual(selection.model.provider, ref.providerId)
})

test("requires a fresh key when moving a provider to another origin", async (t) => {
  const directory = await storage(t)
  const providers = await openProviders(directory)
  const first = await providers.save(relay)
  const edit = { id: first.id, ...relay, apiKey: "" }
  await assert.rejects(providers.save({ ...edit, baseUrl: "https://different.example/v1" }), /API Key/)
  assert.deepEqual(providers.list(), [first])
  const updated = await providers.save({ ...edit, name: "Renamed", models: [first.models[1]] })
  assert.equal(updated.configured, true)
  assert.equal(updated.name, "Renamed")
  assert.equal(providers.getModel({ providerId: first.id, modelId: first.models[0].id }), undefined)

  const file = join(directory, "settings.json")
  const edited = JSON.parse(await readFile(file, "utf8"))
  edited.providers[0].baseUrl = "https://different.example/v1"
  await writeFile(file, JSON.stringify(edited))
  const reopened = await openProviders(directory)
  assert.equal(reopened.list()[0].configured, false)
  assert.equal(reopened.getModel({ providerId: first.id, modelId: first.models[1].id }), undefined)
})

test("rejects unsupported APIs, invalid base URLs, and duplicate model IDs", async (t) => {
  const providers = await openProviders(await storage(t))
  await assert.rejects(providers.save({ ...relay, api: "unsupported" }), /接口格式/)
  await assert.rejects(providers.save({ ...relay, baseUrl: "https://user:secret@relay.example/v1" }), /Base URL/)
  await assert.rejects(providers.save({ ...relay, models: [relay.models[0], relay.models[0]] }), /重复/)
  await assert.rejects(providers.save({ ...relay, models: [{ ...relay.models[0], maxTokens: 0 }] }), /maxTokens/)
  await assert.rejects(providers.save({
    ...relay, models: [{ ...relay.models[0], compat: { maxTokensField: "invalid" } }],
  }), /maxTokensField/)
  assert.deepEqual(providers.list(), [])
})

test("keeps an optional website and rejects non-HTTP ones", async (t) => {
  const directory = await storage(t)
  const providers = await openProviders(directory)
  const saved = await providers.save({ ...relay, website: "https://relay.example/docs" })
  assert.equal(saved.website, "https://relay.example/docs")
  assert.equal((await openProviders(directory)).list()[0].website, "https://relay.example/docs")
  await assert.rejects(providers.save({ ...relay, name: "Bad site", website: "javascript:alert(1)" }), /官网地址/)
  await assert.rejects(providers.save({ ...relay, name: "Bad site", website: "https://user:secret@relay.example" }), /官网地址/)
  assert.deepEqual(providers.list().map((item) => item.name), ["DeepSeek relay"])
})

test("rejects conflicting provider names on creation and rename, ignoring case and surrounding spaces", async (t) => {
  const providers = await openProviders(await storage(t))
  const first = await providers.save(relay)
  const duplicate = { ...relay, name: "  deepseek RELAY  " }
  await assert.rejects(providers.save(duplicate), /名称已存在/)

  const second = await providers.save({ ...relay, name: "Other relay" })
  await assert.rejects(providers.save({ ...duplicate, id: second.id }), /名称已存在/)
  assert.deepEqual(providers.list(), [first, second])
  assert.equal((await providers.save({ ...duplicate, id: first.id, apiKey: "" })).name, "deepseek RELAY")
})

test("provider saves and deletes preserve other settings across restart", async (t) => {
  const directory = await storage(t)
  const file = join(directory, "settings.json")
  const appearance = { theme: "dark" }
  await writeFile(file, JSON.stringify({ appearance, providers: [] }))
  const providers = await openProviders(directory)
  const first = await providers.save({ ...relay, name: "First relay" })
  const other = await providers.save(relay)
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")).appearance, appearance)

  await providers.delete(first.id)
  assert.equal(providers.getModel({ providerId: first.id, modelId: relay.models[0].id }), undefined)
  assert.deepEqual((await openProviders(directory)).list(), [other])
  await providers.delete(other.id)
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { appearance, providers: [] })
  assert.deepEqual((await openProviders(directory)).list(), [])
})

test("uses the default limits for a model the catalog does not know", async (t) => {
  const providers = await openProviders(await storage(t))
  const provider = await providers.save({ ...relay, baseUrl: "https://api.deepseek.com" })
  const model = providers.getModel({ providerId: provider.id, modelId: relay.models[0].id })?.model
  assert.ok(model)
  assert.equal(model.provider, provider.id)
  assert.equal(model.contextWindow, 128000)
  assert.equal(model.maxTokens, 16384)
  assert.equal(model.reasoning, false)
  assert.equal(model.compat, undefined)
})

test("inherits limits and compat for a model the built-in catalog knows", async (t) => {
  const providers = await openProviders(await storage(t))
  const provider = await providers.save({
    ...relay,
    baseUrl: "https://api.deepseek.com",
    models: [{ id: "deepseek-flash", name: "flash" }, { id: "deepseek-v4-pro", name: "pro", maxTokens: 2048 }],
  })
  const flash = providers.getModel({ providerId: provider.id, modelId: "deepseek-flash" })?.model
  assert.ok(flash)
  assert.equal(flash.contextWindow, 1000000)
  assert.equal(flash.maxTokens, 384000)
  assert.equal(flash.reasoning, true)
  const compat = flash.compat as Record<string, unknown> | undefined
  assert.equal(compat?.thinkingFormat, "deepseek")
  assert.equal(compat?.requiresReasoningContentOnAssistantMessages, true)

  // A configured value still wins over the catalog.
  const pro = providers.getModel({ providerId: provider.id, modelId: "deepseek-v4-pro" })?.model
  assert.equal(pro?.maxTokens, 2048)
  assert.equal(pro?.contextWindow, 1000000)
})

test("streams from the selected relay endpoint for each API format", async (t) => {
  const directory = await storage(t)
  const providers = await openProviders(directory)
  const id = "vendor/custom:free"
  const overrides = {
    contextWindow: 65536,
    maxTokens: 2048,
    reasoning: true,
    compat: {
      maxTokensField: "max_tokens", supportsStore: false, supportsReasoningEffort: false,
      requiresReasoningContentOnAssistantMessages: true, thinkingFormat: "deepseek",
    },
  } as const
  const text = "Streamed reply"
  const message = { type: "message", id: "msg", role: "assistant", content: [{ type: "output_text", text }] }
  const formats = [
    {
      api: "openai-completions", path: "/ai/v1/chat/completions", header: "authorization", auth: "Bearer example-api-key",
      events: [
        { id: "chunk", model: id, choices: [{ index: 0, delta: { content: text }, finish_reason: "stop" }] },
        "[DONE]",
      ],
    },
    {
      api: "openai-responses", path: "/ai/v1/responses", header: "authorization", auth: "Bearer example-api-key",
      events: [
        { type: "response.output_item.done", output_index: 0, item: message },
        { type: "response.completed", response: { id: "response", status: "completed", output: [message] } },
      ],
    },
    {
      api: "anthropic-messages", path: "/ai/v1/v1/messages", header: "x-api-key", auth: "example-api-key",
      events: [
        { type: "message_start", message: { id: "message", model: id, usage: { input_tokens: 1, output_tokens: 0 } } },
        { type: "content_block_start", index: 0, content_block: { type: "text", text } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 1 } },
        { type: "message_stop" },
      ],
    },
  ] as const
  for (const format of formats) {
    await t.test(format.api, async (test) => {
      const baseUrl = format.api === "anthropic-messages" ? "https://relay.example/ai/v1/v1/" : relay.baseUrl
      const model = { id, name: id, ...(format.api === "openai-completions" ? overrides : {}) }
      const provider = await providers.save({ ...relay, name: format.api, baseUrl, api: format.api, models: [model] })
      const reopened = await openProviders(directory)
      const selection = reopened.getModel({ providerId: provider.id, modelId: id })
      assert.ok(selection)
      if (format.api === "openai-completions") assert.equal(selection.model.contextWindow, 65536)
      const fetch = test.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init)
        const url = new URL(request.url)
        assert.equal(url.origin + url.pathname, "https://relay.example" + format.path)
        assert.equal(request.headers.get(format.header), format.auth)
        assert.equal(request.redirect, "error")
        const payload = await request.json()
        assert.equal(payload.model, id)
        if (format.api === "openai-completions") {
          assert.equal(payload.max_tokens, 2048)
          assert.equal(payload.max_completion_tokens, undefined)
          assert.equal(payload.store, undefined)
          assert.deepEqual(payload.thinking, { type: "disabled" })
        }
        const stream = format.events.map((event) => {
          if (typeof event === "string") return `data: ${event}\n\n`
          const name = "type" in event ? `event: ${event.type}\n` : ""
          return `${name}data: ${JSON.stringify(event)}\n\n`
        }).join("")
        return new Response(stream, { headers: { "content-type": "text/event-stream" } })
      })
      const result = await selection.runtime.streamSimple(selection.model, {
        messages: [{ role: "user", content: "Hello", timestamp: 1 }],
      }).result()
      assert.equal(result.stopReason, "stop", result.errorMessage)
      assert.ok(result.content.some((item) => item.type === "text" && item.text === text))
      assert.equal(fetch.mock.callCount(), 1)
    })
  }
})

test("a codex client identity replaces the User-Agent sent to the relay", async (t) => {
  const providers = await openProviders(await storage(t))
  const text = "Streamed reply"
  const events = [
    { id: "chunk", model: relay.models[0].id, choices: [{ index: 0, delta: { content: text }, finish_reason: "stop" }] },
    "[DONE]",
  ]
  const agents: (string | null)[] = []
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    agents.push(new Request(input, init).headers.get("user-agent"))
    const stream = events.map((event) => typeof event === "string"
      ? `data: ${event}\n\n`
      : `data: ${JSON.stringify(event)}\n\n`).join("")
    return new Response(stream, { headers: { "content-type": "text/event-stream" } })
  })

  async function stream(client?: SaveProviderInput["client"]) {
    const provider = await providers.save({ ...relay, name: `relay-${agents.length}`, ...(client && { client }) })
    const selection = providers.getModel({ providerId: provider.id, modelId: relay.models[0].id })
    assert.ok(selection)
    const result = await selection.runtime.streamSimple(selection.model, {
      messages: [{ role: "user", content: "Hello", timestamp: 1 }],
    }).result()
    assert.equal(result.stopReason, "stop", result.errorMessage)
  }

  await stream()
  await stream({ preset: "codex" })
  await stream({ preset: "codex", userAgent: "codex_cli_rs/9.9.9" })

  assert.match(agents[0] ?? "", /^pi\//)
  assert.equal(agents[1], "codex_cli_rs/0.50.0")
  assert.equal(agents[2], "codex_cli_rs/9.9.9")
})

test("rejects unknown client presets and User-Agent overrides on the default client", async (t) => {
  const providers = await openProviders(await storage(t))
  await assert.rejects(providers.save({ ...relay, client: { preset: "claude-code" as never } }), /客户端身份/)
  await assert.rejects(providers.save({ ...relay, client: { preset: "codex", userAgent: "  " } }), /User-Agent/)
  await assert.rejects(providers.save({ ...relay, client: { preset: "codex", userAgent: "a\nb" } }), /User-Agent/)
  await assert.rejects(providers.save({ ...relay, client: { preset: "codex", userAgent: "x".repeat(257) } }), /User-Agent/)
  await assert.rejects(providers.save({ ...relay, client: { preset: "default", userAgent: "pi" } }), /默认客户端/)
  assert.deepEqual(providers.list(), [])
})
