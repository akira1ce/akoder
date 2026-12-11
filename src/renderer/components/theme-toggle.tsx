import { Moon, Sun } from "lucide-react"
import { Button } from "./button.tsx"
import { useTheme } from "../theme.ts"

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme()
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={theme === "dark" ? <Sun className="text-muted" /> : <Moon className="text-muted" />}
      className={`w-full justify-start font-medium ${className ?? ""}`}
      aria-label={theme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
      onClick={toggle}
    >
      {theme === "dark" ? "浅色主题" : "深色主题"}
    </Button>
  )
}
