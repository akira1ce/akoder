import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "electron-vite"

export default defineConfig({
  main: {},
  preload: {
    build: {
      rollupOptions: { output: { format: "cjs", entryFileNames: "[name].cjs" } },
    },
  },
  renderer: {
    root: "src/renderer",
    plugins: [react(), tailwindcss(), {
      name: "akoder-csp",
      transformIndexHtml(_html, { server }) {
        const source = server ? "'self' 'unsafe-inline'" : "'self'"
        const connect = server ? "'self' ws:" : "'self'"
        const content = `default-src 'self'; script-src ${source}; style-src 'self' 'unsafe-inline'; connect-src ${connect}; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'`
        return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content }, injectTo: "head-prepend" }]
      },
    }],
  },
})
