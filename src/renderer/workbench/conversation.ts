import type { Activity, TaskStatus } from "../../shared/workbench.ts"
import type { ConversationRow, ToolGroup } from "./types.ts"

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
