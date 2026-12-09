import { create } from "zustand"
import type { ModelStatus } from "../../shared/workbench.ts"

export const useSettings = create<{ model: ModelStatus | null }>()(() => ({ model: null }))

export function setModel(model: ModelStatus) {
  useSettings.setState({ model })
}
