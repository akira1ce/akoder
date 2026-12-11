import type { Activity, TaskStatus, TurnChanges } from "../../shared/workbench.ts"
import type { ConversationRow, ToolGroup } from "./types.ts"

export function latestTurnChanges(entries: readonly Activity[]): TurnChanges | undefined {
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = entries[index]
    if (entry.role === "changes") return entry
    if (entry.role === "user") return undefined
  }
}

export function groupToolCalls(entries: readonly Activity[], status: TaskStatus): ConversationRow[] {
  const lastPrompt = status === "running" || status === "waiting"
    ? entries.findLastIndex((item) => item.role === "user")
    : entries.length
  const rows: ConversationRow[] = []
  let group: ToolGroup | undefined
  let groupIndex = 0
  for (const [index, item] of entries.entries()) {
    if (item.role !== "tool") {
      if (item.role === "user") group = undefined
      rows.push(item)
      continue
    }
    if (group) {
      group.tools.push(item)
      rows.splice(groupIndex, 1)
    } else {
      group = { id: item.id, role: "tools", active: index > lastPrompt, tools: [item] }
    }
    groupIndex = rows.length
    rows.push(group)
  }
  return rows
}
