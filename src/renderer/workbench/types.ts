export type Selection = { kind: "session"; id: string } | { kind: "workspace"; path: string }

export interface Draft {
  text: string
  pending: "send" | "cancel" | "model" | null
  error: string | null
}
