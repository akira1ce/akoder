import type { Activity } from "../../shared/workbench.ts"

export type Selection = { kind: "session"; id: string } | { kind: "workspace"; path: string }

export interface FileReference {
  name: string
  path: string
}

export type ComposerPart = string | FileReference

export interface Draft {
  parts: ComposerPart[]
  pending: "send" | "cancel" | "model" | "compact" | "paste" | null
  sendingRevision?: number
  error: string | null
}

export type ToolActivity = Extract<Activity, { role: "tool" }>

export interface ToolGroup {
  id: string
  role: "tools"
  tools: [ToolActivity, ...ToolActivity[]]
  active: boolean
}

export type ConversationRow = Exclude<Activity, ToolActivity> | ToolGroup
