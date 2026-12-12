import assert from "node:assert/strict"
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import {
  mcpConfigFile, mcpConfigForSession, mergeMcp, parseMcpConfig, parseMcpImport, previewMcp, readMcp, saveMcp,
} from "../src/main/mcp.ts"

test("stdio and HTTP servers are parsed, exposure defaults to direct", () => {
  const { config, errors } = parseMcpConfig(JSON.stringify({
    mcpServers: {
      codegraph: { command: "codegraph", args: ["serve", "--mcp"], description: "代码图谱" },
      docs: { type: "http", url: "https://example.test/mcp", exposure: "deferred" },
      off: { command: "x", enabled: false },
    },
  }), "mcp.json")

  assert.deepEqual(errors, [])
  assert.deepEqual(config.servers.map((server) => [server.name, server.config.exposure]), [
    ["codegraph", "direct"],
    ["docs", "deferred"],
    ["off", "direct"],
  ])
  assert.equal(config.servers[0]?.source, "mcp.json")
})

test("invalid entries are reported and skipped", () => {
  const { config, errors } = parseMcpConfig(JSON.stringify({
    mcpServers: {
      "bad name": { command: "x" },
      number: 3,
      empty: { description: "没有 command 或 url" },
      badType: { type: "sse", url: "https://example.test" },
      badExposure: { command: "x", exposure: "sometimes" },
      fine: { command: "y" },
    },
  }), "mcp.json")

  assert.deepEqual(config.servers.map((server) => server.name), ["fine"])
  assert.equal(errors.length, 5)
  assert.ok(errors.some((error) => error.includes("bad name")))
  assert.ok(errors.some((error) => error.includes("exposure")))
})

test("broken JSON has no servers and reports the problem", () => {
  const { config, errors } = parseMcpConfig("{", "mcp.json")
  assert.deepEqual(config.servers, [])
  assert.deepEqual(errors, ["不是合法的 JSON"])
  assert.deepEqual(parseMcpConfig("[]", "mcp.json").errors, ["顶层必须是对象"])
  assert.deepEqual(parseMcpConfig("", "mcp.json").config, { servers: [], errors: [] })
})

test("read, save and reload round-trip through the storage directory", async (t) => {
  const storage = await mkdtemp(join(tmpdir(), "akoder-mcp-"))
  t.after(() => rm(storage, { recursive: true, force: true }))

  const empty = await readMcp(storage)
  assert.equal(empty.path, mcpConfigFile(storage))
  assert.equal(empty.exists, false)
  assert.deepEqual(empty.servers, [])
  assert.equal(mcpConfigForSession(storage).servers.length, 0)

  const saved = await saveMcp(storage, JSON.stringify({ mcpServers: { codegraph: { command: "codegraph", args: ["serve", "--mcp"] } } }))
  assert.equal(saved.exists, true)
  assert.deepEqual(saved.servers, [{
    name: "codegraph", kind: "stdio", target: "codegraph", enabled: true, exposure: "direct",
  }])
  assert.ok((await readFile(mcpConfigFile(storage), "utf8")).endsWith("\n"))
  assert.equal((await stat(mcpConfigFile(storage))).mode & 0o777, 0o600)
  assert.equal(mcpConfigForSession(storage).servers.length, 1)

  await assert.rejects(saveMcp(storage, "{"), /不是合法的 JSON/)
  assert.equal(mcpConfigForSession(storage).servers.length, 1)

  await writeFile(mcpConfigFile(storage), "{oops", "utf8")
  assert.deepEqual(mcpConfigForSession(storage), { servers: [], errors: ["不是合法的 JSON"] })
})

test("pasted configuration is read in the shapes people actually copy", () => {
  const codegraph = { name: "codegraph", raw: { type: "stdio", command: "codegraph", args: ["serve", "--mcp"] } }
  for (const text of [
    JSON.stringify({ mcpServers: { codegraph: codegraph.raw } }),
    JSON.stringify({ servers: { codegraph: codegraph.raw } }),
    JSON.stringify({ codegraph: codegraph.raw }),
  ]) {
    assert.deepEqual(parseMcpImport(text), { servers: [codegraph], errors: [] })
  }

  assert.deepEqual(parseMcpImport(JSON.stringify(codegraph.raw)).errors, ["请把服务器放进 mcpServers 下，用名字作键"])
  assert.deepEqual(parseMcpImport("{").errors, ["不是合法的 JSON"])
  assert.deepEqual(parseMcpImport("{}").errors, ["没有解析到服务器"])
  assert.equal(parseMcpImport(JSON.stringify({ mcpServers: { bad: { args: [] } } })).errors.length, 1)
})

test("merging adds servers, keeps the rest of the file and refuses names already taken", async (t) => {
  const storage = await mkdtemp(join(tmpdir(), "akoder-mcp-merge-"))
  t.after(() => rm(storage, { recursive: true, force: true }))
  await writeFile(mcpConfigFile(storage), JSON.stringify({
    proxy: "http://example.test",
    mcpServers: { existing: { command: "old", env: { TOKEN: "keep-me" } } },
  }), "utf8")

  const merged = await mergeMcp(storage, JSON.stringify({
    mcpServers: { codegraph: { type: "stdio", command: "codegraph", args: ["serve", "--mcp"], autoApprove: true } },
  }))
  assert.deepEqual(merged.servers.map((server) => server.name), ["existing", "codegraph"])
  const written = JSON.parse(await readFile(mcpConfigFile(storage), "utf8"))
  assert.equal(written.proxy, "http://example.test")
  assert.deepEqual(written.mcpServers.existing, { command: "old", env: { TOKEN: "keep-me" } })
  // Unknown fields from other clients survive so a later edit here does not silently drop them.
  assert.equal(written.mcpServers.codegraph.autoApprove, true)

  await assert.rejects(mergeMcp(storage, JSON.stringify({ mcpServers: { existing: { command: "new" } } })), /已存在：existing/)
  assert.deepEqual(JSON.parse(await readFile(mcpConfigFile(storage), "utf8")).mcpServers.existing, { command: "old", env: { TOKEN: "keep-me" } })

  await assert.rejects(mergeMcp(storage, "{"), /不是合法的 JSON/)
  await assert.rejects(mergeMcp(storage, JSON.stringify({ mcpServers: {} })), /没有解析到服务器/)

  const preview = await previewMcp(storage, JSON.stringify({ mcpServers: { existing: { command: "x" }, fresh: { command: "y" } } }))
  assert.deepEqual(preview.conflicts, ["existing"])
  assert.deepEqual(preview.servers.map((server) => server.name), ["existing", "fresh"])
})

test("merging into a broken mcp.json leaves the file alone", async (t) => {
  const storage = await mkdtemp(join(tmpdir(), "akoder-mcp-broken-"))
  t.after(() => rm(storage, { recursive: true, force: true }))
  await writeFile(mcpConfigFile(storage), "{oops", "utf8")

  await assert.rejects(mergeMcp(storage, JSON.stringify({ mcpServers: { x: { command: "y" } } })), /不是合法 JSON/)
  assert.equal(await readFile(mcpConfigFile(storage), "utf8"), "{oops")
})
