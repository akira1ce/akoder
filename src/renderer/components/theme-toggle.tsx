import { Moon, Sun } from "lucide-react"
import { Button } from "./button.tsx"
import { useTheme } from "@render/theme.ts"

export function ThemeToggle({ className, compact = false }: { className?: string; compact?: boolean }) {
  const { theme, toggle } = useTheme()
  const label = theme === "dark" ? "切换到浅色主题" : "切换到深色主题"
  return (
    <Button
      variant="ghost"
      size="sm"
      icon={theme === "dark" ? <Sun className="text-muted" /> : <Moon className="text-muted" />}
      className={compact ? `shrink-0 ${className ?? ""}` : `w-full justify-start font-medium ${className ?? ""}`}
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      {compact ? undefined : theme === "dark" ? "浅色主题" : "深色主题"}
    </Button>
  )
}
