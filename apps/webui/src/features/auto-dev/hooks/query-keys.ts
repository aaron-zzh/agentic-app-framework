/**
 * 自动开发的 TanStack Query 键
 * @author AaronZZH & Kiro
 */

export const autoDevKeys = {
  all: ["auto-dev"] as const,
  projects: ["auto-dev", "projects"] as const,
  project: (id: number) => ["auto-dev", "project", id] as const,
  tasks: (projectId: number) => ["auto-dev", "tasks", projectId] as const,
  /** 所有项目的任务列表，用于任务状态变化后统一失效 */
  tasksAll: ["auto-dev", "tasks"] as const,
  task: (id: number) => ["auto-dev", "task", id] as const,
  events: (taskId: number) => ["auto-dev", "events", taskId] as const,
  diff: (taskId: number) => ["auto-dev", "diff", taskId] as const,
  pending: (projectId: number) => ["auto-dev", "pending", projectId] as const
}
