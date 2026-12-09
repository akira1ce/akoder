import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import type { WorkbenchApi } from "../shared/workbench.ts"
import { App } from "./app.tsx"
import "./global.css"

declare global {
  interface Window {
    akoder?: WorkbenchApi
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App api={window.akoder} />
  </StrictMode>,
)
