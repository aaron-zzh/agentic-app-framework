/**
 * 任务状态、类型的展示文案与看板分组
 * @author AaronZZH & Kiro
 */

import type { DevTask, TaskKind, TaskStatus } from "@/lib/api/rest/auto-dev/types"

export type StatusTone = "muted" | "info" | "warning" | "success" | "danger"

export const STATUS_META: Record<TaskStatus, { label: string; tone: StatusTone }> = {
  DRAFT: { label: "草稿", tone: "muted" },
  READY: { label: "就绪", tone: "info" },
  RUNNING: { label: "运行中", tone: "info" },
  WAITING_INPUT: { label: "等待授权", tone: "warning" },
  VERIFYING: { label: "验证中", tone: "info" },
  IN_REVIEW: { label: "待审核", tone: "warning" },
  MERGED: { label: "已合并", tone: "success" },
  FAILED: { label: "失败", tone: "danger" },
  INTERRUPTED: { label: "已中断", tone: "danger" },
  CANCELLED: { label: "已取消", tone: "muted" }
}

export const TONE_CLASS: Record<StatusTone, string> = {
  muted: "border-border text-muted-foreground",
  info: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  warning: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  success: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  danger: "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400"
}

export const KIND_LABEL: Record<TaskKind, string> = {
  PLAN: "规划",
  CONTRACT: "契约",
  BACKEND: "后端",
  FRONTEND: "前端",
  DOC: "文档",
  OTHER: "其他"
}

/** 可以创建的任务类型，规划任务走专门的入口 */
export const CREATABLE_KINDS: readonly TaskKind[] = [
  "CONTRACT",
  "BACKEND",
  "FRONTEND",
  "DOC",
  "OTHER"
]

export interface BoardColumn {
  id: string
  label: string
  statuses: readonly TaskStatus[]
}

/** 看板分列。手机上改成顶部页签，分组相同 */
export const BOARD_COLUMNS: readonly BoardColumn[] = [
  { id: "todo", label: "待开始", statuses: ["DRAFT", "READY"] },
  { id: "running", label: "进行中", statuses: ["RUNNING", "WAITING_INPUT", "VERIFYING"] },
  { id: "review", label: "待审核", statuses: ["IN_REVIEW"] },
  { id: "done", label: "已合并", statuses: ["MERGED"] },
  { id: "problem", label: "未完成", statuses: ["FAILED", "INTERRUPTED", "CANCELLED"] }
]

/** 仍在占用工作区或会话的状态 */
export const ACTIVE_STATUSES: readonly TaskStatus[] = ["RUNNING", "WAITING_INPUT", "VERIFYING"]

/** 就绪但还在等依赖的任务，返回尚未合并的依赖任务序号。其他情况为空数组 */
export function unmetDependencies(task: DevTask, all: readonly DevTask[]): number[] {
  if (task.status !== "READY" || task.dependsOn.length === 0) {
    return []
  }
  const byId = new Map(all.map((item) => [item.id, item]))
  return task.dependsOn
    .map((id) => byId.get(id))
    .filter((dep): dep is DevTask => dep !== undefined && dep.status !== "MERGED")
    .map((dep) => dep.seq)
}
