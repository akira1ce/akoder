import { Check, Copy } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "./button.tsx"

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Clipboard access can be refused; fall back to the legacy command.
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "")
    area.style.position = "fixed"
    area.style.opacity = "0"
    document.body.append(area)
    area.select()
    const copied = document.execCommand("copy")
    area.remove()
    return copied
  }
}

export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    if (!(await copyText(text))) return
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      icon={copied ? <Check className="size-3.5 text-positive" /> : <Copy className="size-3.5" />}
      aria-label={copied ? "已复制" : label}
      title={copied ? "已复制" : label}
      className={className}
      onClick={() => { void copy() }}
    />
  )
}
