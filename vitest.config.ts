import { fileURLToPath } from "node:url"

export default {
  resolve: {
    alias: [
      { find: /^@render\//, replacement: fileURLToPath(new URL("./src/renderer/", import.meta.url)) },
      { find: /^@\//, replacement: fileURLToPath(new URL("./src/", import.meta.url)) },
    ],
  },
  test: {
    environment: "node",
  },
}
