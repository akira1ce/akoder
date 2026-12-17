import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "electron-vite"

const alias = [
  { find: /^@render\//, replacement: fileURLToPath(new URL("./src/renderer/", import.meta.url)) },
  { find: /^@\//, replacement: fileURLToPath(new URL("./src/", import.meta.url)) },
]

// The renderer boots its theme from one inline script in index.html. A production
// CSP cannot use 'unsafe-inline', so allow that script by hash instead.
function inlineScriptHashes(html: string) {
  return Array.from(html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi),
    (match) => `'sha256-${createHash("sha256").update(match[1], "utf8").digest("base64")}'`)
}

export default defineConfig({
  main: { resolve: { alias } },
  preload: {
    resolve: { alias },
    build: {
      rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    root: "src/renderer",
    resolve: { alias },
    plugins: [react(), tailwindcss(), {
      name: "akoder-csp",
      transformIndexHtml(html, { server }) {
        const script = server ? "'self' 'unsafe-inline'" : ["'self'", ...inlineScriptHashes(html)].join(" ")
        const connect = server ? "'self' ws:" : "'self'"
        const content = `default-src 'self'; script-src ${script}; style-src 'self' 'unsafe-inline'; connect-src ${connect}; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`
        return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content }, injectTo: "head-prepend" }]
      },
    }],
  },
})
