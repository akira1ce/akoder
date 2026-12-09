import type { TaskStatus } from "../shared/workbench.ts"

export const taskStatus = {
  idle: { label: "就绪", dot: "bg-muted/70" },
  running: { label: "运行中", dot: "bg-accent" },
  waiting: { label: "待确认", dot: "bg-warning" },
  error: { label: "出错", dot: "bg-danger" },
} satisfies Record<TaskStatus, { label: string; dot: string }>
