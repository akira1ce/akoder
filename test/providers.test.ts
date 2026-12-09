import assert from "node:assert/strict"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { Providers } from "../src/main/providers.ts"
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

test("restores providers from a JSON array without exposing the API keys", async (t) => {
  const directory = await storage(t)
  const providers = await Providers.open(directory, secrets)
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
  const reopened = await Providers.open(directory, secrets)
  assert.deepEqual(reopened.list(), [first, second])
  assert.deepEqual(reopened.defaultModel(), { providerId: first.id, modelId: "vendor/deepseek-flash" })
})

test("requires a fresh key when moving a provider to another origin", async (t) => {
  const directory = await storage(t)
  const providers = await Providers.open(directory, secrets)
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
  const reopened = await Providers.open(directory, secrets)
  assert.equal(reopened.list()[0].configured, false)
  assert.equal(reopened.getModel({ providerId: first.id, modelId: first.models[1].id }), undefined)
})

test("rejects unsupported APIs, invalid base URLs, and duplicate model IDs", async (t) => {
  const providers = await Providers.open(await storage(t), secrets)
  await assert.rejects(providers.save({ ...relay, api: "unsupported" }), /接口格式/)
  await assert.rejects(providers.save({ ...relay, baseUrl: "https://user:secret@relay.example/v1" }), /Base URL/)
  await assert.rejects(providers.save({ ...relay, models: [relay.models[0], relay.models[0]] }), /重复/)
  assert.deepEqual(providers.list(), [])
})

test("rejects conflicting provider names on creation and rename, ignoring case and surrounding spaces", async (t) => {
  const providers = await Providers.open(await storage(t), secrets)
  const first = await providers.save(relay)
  const duplicate = { ...relay, name: "  deepseek RELAY  " }
  await assert.rejects(providers.save(duplicate), /名称已存在/)

  const second = await providers.save({ ...relay, name: "Other relay" })
  await assert.rejects(providers.save({ ...duplicate, id: second.id }), /名称已存在/)
  assert.deepEqual(providers.list(), [first, second])
  assert.equal((await providers.save({ ...duplicate, id: first.id, apiKey: "" })).name, "deepseek RELAY")
})

test("deleting a provider removes its models and persists across restart", async (t) => {
  const directory = await storage(t)
  await writeFile(join(directory, "deepseek.key"), secrets.encryptString("legacy-api-key"))
  const providers = await Providers.open(directory, secrets)
  const other = await providers.save(relay)

  await providers.delete("deepseek")
  assert.equal(providers.getModel({ providerId: "deepseek", modelId: "deepseek-flash" }), undefined)
  assert.deepEqual((await Providers.open(directory, secrets)).list(), [other])
  await providers.delete(other.id)
  assert.deepEqual(JSON.parse(await readFile(join(directory, "settings.json"), "utf8")), { providers: [] })
  assert.deepEqual((await Providers.open(directory, secrets)).list(), [])
})

test("migrates a legacy key to the official DeepSeek endpoint", async (t) => {
  const directory = await storage(t)
  await writeFile(join(directory, "deepseek.key"), secrets.encryptString("legacy-api-key"))
  const providers = await Providers.open(directory, secrets)
  const [deepSeek] = providers.list()
  assert.equal(deepSeek.id, "deepseek")
  assert.equal(deepSeek.baseUrl, "https://api.deepseek.com")
  assert.equal(deepSeek.configured, true)
  assert.equal(providers.getModel({ providerId: "deepseek", modelId: "deepseek-flash" })?.model.baseUrl, "https://api.deepseek.com")
  assert.deepEqual((await Providers.open(directory, secrets)).list(), [deepSeek])
})

test("streams from the selected relay endpoint for each API format", async (t) => {
  const directory = await storage(t)
  const providers = await Providers.open(directory, secrets)
  const id = "vendor/deepseek-flash"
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
      const provider = await providers.save({ ...relay, name: format.api, baseUrl, api: format.api })
      const reopened = await Providers.open(directory, secrets)
      const selection = reopened.getModel({ providerId: provider.id, modelId: id })
      assert.ok(selection)
      const fetch = test.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init)
        const url = new URL(request.url)
        assert.equal(url.origin + url.pathname, "https://relay.example" + format.path)
        assert.equal(request.headers.get(format.header), format.auth)
        assert.equal(request.redirect, "error")
        assert.equal((await request.json()).model, id)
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
