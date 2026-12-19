/**
 * 规划任务的产出：列出由这个规划任务提交的草稿任务，可一次确认
 * @author AaronZZH & Kiro
 */

"use client"

import { useRouter } from "next/navigation"
import type { DevTask } from "@/lib/api/rest/auto-dev/types"
import { useStartTasks } from "../hooks/use-tasks"
import { KIND_LABEL, STATUS_META } from "../status"
import { AgentPlan, type AgentPlanItem } from "./agent/AgentPlan"

interface TaskPlanSectionProps {
  plan: DevTask
  /** 同项目的全部任务 */
  siblings: DevTask[]
}

export function TaskPlanSection({ plan, siblings }: TaskPlanSectionProps) {
  const router = useRouter()
  const startAll = useStartTasks()
  const drafts = siblings.filter((task) => task.originRef === `plan:${plan.id}`)
  if (drafts.length === 0) {
    return null
  }
  const seqById = new Map(siblings.map((task) => [task.id, task.seq]))
  const items: AgentPlanItem[] = drafts.map((task) => ({
    id: task.id,
    seq: task.seq,
    title: task.title,
    kindLabel: KIND_LABEL[task.kind],
    statusLabel: STATUS_META[task.status].label,
    dependsOn: task.dependsOn.flatMap((id) => seqById.get(id) ?? []),
    draft: task.status === "DRAFT"
  }))
  return (
    <AgentPlan
      items={items}
      confirming={startAll.isPending}
      onConfirmAll={(ids) => startAll.mutate(ids)}
      onOpen={(id) => router.push(`/auto-dev/${plan.projectId}/tasks/${id}`)}
    />
  )
}
