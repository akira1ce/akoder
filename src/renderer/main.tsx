import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import type { WorkbenchApi } from "../shared/workbench.ts"
import { App } from "./app.tsx"
import { TitleBar } from "./components/title-bar.tsx"
import "./global.css"

declare global {
  interface Window {
    akoder?: WorkbenchApi
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TitleBar />
    <App api={window.akoder} />
  </StrictMode>,
)
