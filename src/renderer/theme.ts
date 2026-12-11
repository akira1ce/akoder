import { useCallback, useEffect, useState } from "react"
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

/** Follows the `dark` class on <html>, which the theme toggle and the boot script both set. */
export function useDarkMode() {
  const [dark, setDark] = useState(() => currentTheme() === "dark")
  useEffect(() => {
    const root = document.documentElement
    const observer = new MutationObserver(() => setDark(root.classList.contains("dark")))
    observer.observe(root, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])
  return dark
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
