import { useCallback, useEffect, useState } from "react"
import type { Theme, WorkbenchAppearance } from "../shared/workbench.ts"

export type { Theme }

const storageKey = "akoder:theme"

/** The theme actually painted right now. */
export function currentTheme(): "light" | "dark" {
  return document.documentElement.classList.contains("dark") ? "dark" : "light"
}

/** The selected mode, which may be "system". */
export function currentThemeMode(): Theme {
  try {
    const value = localStorage.getItem(storageKey)
    return value === "light" || value === "dark" || value === "system" ? value : "system"
  } catch {
    return "system"
  }
}

export function resolveTheme(mode: Theme): "light" | "dark" {
  if (mode !== "system") return mode
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"
}

export function applyTheme(mode: Theme) {
  const root = document.documentElement
  const resolved = resolveTheme(mode)
  root.classList.toggle("dark", resolved === "dark")
  root.style.colorScheme = resolved
  try {
    localStorage.setItem(storageKey, mode)
  } catch {
    // The selected theme still applies for this window.
  }
}

/** Follows the `dark` class on <html>, which the theme toggle and the boot script both set. */
/**
 * Fonts live as CSS variables on <html>; an empty value drops back to the built-in stack.
 * They are mirrored into localStorage so index.html can apply them before the first paint.
 */
export function applyAppearance(appearance: WorkbenchAppearance) {
  const root = document.documentElement
  const variables = [
    ["--font-sans", "akoder:font", appearance.fontFamily],
    ["--font-mono", "akoder:mono-font", appearance.monoFontFamily],
  ] as const
  for (const [variable, storage, value] of variables) {
    if (value) root.style.setProperty(variable, value)
    else root.style.removeProperty(variable)
    try {
      if (value) localStorage.setItem(storage, value)
      else localStorage.removeItem(storage)
    } catch {
      // A blocked storage only loses the saved appearance.
    }
  }
}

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
  const [mode, setMode] = useState<Theme>(currentThemeMode)
  const [theme, setTheme] = useState<"light" | "dark">(currentTheme)

  // While the mode follows the OS, a system change repaints immediately.
  useEffect(() => {
    if (mode !== "system") return
    const query = window.matchMedia("(prefers-color-scheme: dark)")
    const sync = () => {
      applyTheme("system")
      setTheme(currentTheme())
    }
    query.addEventListener("change", sync)
    return () => query.removeEventListener("change", sync)
  }, [mode])

  const select = useCallback((next: Theme) => {
    applyTheme(next)
    setMode(next)
    setTheme(currentTheme())
    void window.akoder?.setTheme(next).catch(() => {})
  }, [])

  const toggle = useCallback(() => {
    select(theme === "dark" ? "light" : "dark")
  }, [select, theme])

  return { mode, theme, select, toggle }
}
