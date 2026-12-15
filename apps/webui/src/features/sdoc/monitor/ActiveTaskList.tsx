/**
 * 助理进行中的任务列表：当前用户未终结的任务及状态，随任务事件刷新。
 * 仪表盘的「助理状态」与座舱底栏的监控区共用。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { STATUS_LABEL, TaskStatusIcon } from "@/features/chatter/task/TaskPanel"
import { useActiveTasks } from "@/lib/api/rest/ai/task"

interface ActiveTaskListProps {
  /** 最多列出的任务数，不传则全部列出 */
  limit?: number
}

export function ActiveTaskList({ limit }: ActiveTaskListProps) {
  const { data: tasks, isLoading, isError } = useActiveTasks()
  const count = tasks?.length ?? 0

  if (isLoading) return <Skeleton className="h-20 w-full rounded-lg" />
  if (isError) return <p className="text-muted-foreground text-xs">助理状态暂不可用</p>
  if (count === 0)
    return <p className="text-muted-foreground text-xs">助理空闲，没有进行中的任务</p>

  return (
    <>
      <p className="mb-2 text-muted-foreground text-xs">进行中 {count} 项</p>
      <ul className="space-y-2">
        {tasks?.slice(0, limit).map((task) => (
          <li key={task.taskId} className="flex items-center gap-2 text-sm">
            <TaskStatusIcon status={task.status} />
            <span className="min-w-0 flex-1 truncate">{task.goal ?? "未命名任务"}</span>
            <span className="shrink-0 text-muted-foreground text-xs">
              {STATUS_LABEL[task.status]}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}
