/**
 * 任务改动：读取任务分支相对基线的 diff。非 git 项目的任务没有分支，也就没有 diff
 * @author AaronZZH & Kiro
 */

"use client"

import { Skeleton } from "@/components/ui/skeleton"
import type { DevTask } from "@/lib/api/rest/auto-dev/types"
import { useTaskDiff } from "../hooks/use-tasks"
import { AgentDiff } from "./agent/AgentDiff"

interface TaskDiffPanelProps {
  task: DevTask
  /** 当前页签是否在看改动，不在时不发请求 */
  active: boolean
}

export function TaskDiffPanel({ task, active }: TaskDiffPanelProps) {
  const isolated = task.branch !== null && task.baseCommit !== null
  const diff = useTaskDiff(task.id, active && isolated)
  if (!isolated) {
    return (
      <p className="py-8 text-center text-muted-foreground text-sm">
        这个任务没有独立分支（非 git 项目或规划任务），没有改动可比较
      </p>
    )
  }
  if (diff.isLoading) {
    return <Skeleton className="h-32 w-full" />
  }
  if (diff.isError) {
    return (
      <p className="py-8 text-center text-muted-foreground text-sm">
        工作区已清理或暂时不可用，无法读取改动
      </p>
    )
  }
  return <AgentDiff diff={diff.data ?? ""} />
}
