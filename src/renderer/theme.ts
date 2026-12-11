import { useCallback, useState } from "react"
import type { Theme } from "../shared/workbench.ts"

export type { Theme }

const storageKey = "akoder:theme"

export function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light"
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement
  root.classList.toggle("dark", theme === "dark")
  root.style.colorScheme = theme
  try {
    localStorage.setItem(storageKey, theme)
  } catch {
    // The selected theme still applies for this window.
  }
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(currentTheme)
  const toggle = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark"
    applyTheme(next)
    setTheme(next)
    void window.akoder?.setTheme(next).catch(() => {})
  }, [theme])
  return { theme, toggle }
}
