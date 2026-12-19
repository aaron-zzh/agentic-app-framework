/**
 * 任务详情：信息、会话时间线、改动，待处理授权与操作固定在底部，手机上单手可用
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AgentPermission } from "@/features/auto-dev/components/agent/AgentPermission"
import { TaskActionBar } from "@/features/auto-dev/components/TaskActionBar"
import { TaskDiffPanel } from "@/features/auto-dev/components/TaskDiffPanel"
import { TaskFormDialog } from "@/features/auto-dev/components/TaskFormDialog"
import { TaskInfoPanel } from "@/features/auto-dev/components/TaskInfoPanel"
import { TaskPlanSection } from "@/features/auto-dev/components/TaskPlanSection"
import { TaskTimeline } from "@/features/auto-dev/components/TaskTimeline"
import { useDecidePermission, useTaskEvents } from "@/features/auto-dev/hooks/use-task-events"
import { useTask, useTasks } from "@/features/auto-dev/hooks/use-tasks"
import { pendingPermissions } from "@/features/auto-dev/timeline"

interface AutoDevTaskViewProps {
  projectId: number
  taskId: number
}

export function AutoDevTaskView({ projectId, taskId }: AutoDevTaskViewProps) {
  const task = useTask(taskId)
  const siblings = useTasks(projectId)
  const events = useTaskEvents(taskId)
  const decide = useDecidePermission(taskId)
  const [tab, setTab] = useState("timeline")
  const [editing, setEditing] = useState(false)
  const pending = pendingPermissions(events.timeline)

  return (
    <div className="mx-auto max-w-3xl px-4 pt-4">
      <Link
        href={`/auto-dev/${projectId}`}
        className="mb-3 inline-flex items-center gap-1 text-muted-foreground text-sm"
      >
        <ChevronLeft className="size-4" />
        任务看板
      </Link>

      {task.isLoading ? <Skeleton className="h-40 w-full" /> : null}
      {task.isError ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
          任务读取失败
        </p>
      ) : null}

      {task.data ? (
        <div className="space-y-4 pb-4">
          <TaskInfoPanel task={task.data} siblings={siblings.data ?? []} />
          {task.data.kind === "PLAN" ? (
            <TaskPlanSection plan={task.data} siblings={siblings.data ?? []} />
          ) : null}

          <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
            <TabsList>
              <TabsTrigger value="timeline">会话记录</TabsTrigger>
              <TabsTrigger value="diff">改动</TabsTrigger>
            </TabsList>
            <TabsContent value="timeline" className="pt-2">
              <TaskTimeline taskId={taskId} items={events.timeline} loading={events.isLoading} />
            </TabsContent>
            <TabsContent value="diff" className="pt-2">
              <TaskDiffPanel task={task.data} active={tab === "diff"} />
            </TabsContent>
          </Tabs>

          <div className="sticky bottom-0 -mx-4 space-y-3 border-t bg-background/95 px-4 py-3 backdrop-blur">
            {pending.length > 0 ? (
              <div className="max-h-[45vh] space-y-2 overflow-y-auto">
                {pending.map((payload) => (
                  <AgentPermission
                    key={payload.permissionId}
                    payload={payload}
                    submitting={decide.isPending}
                    onDecide={(optionId) =>
                      decide.mutate({ permissionId: payload.permissionId, optionId })
                    }
                  />
                ))}
              </div>
            ) : null}
            <TaskActionBar task={task.data} onEdit={() => setEditing(true)} />
          </div>

          {editing ? (
            <TaskFormDialog
              projectId={projectId}
              tasks={siblings.data ?? []}
              task={task.data}
              open
              onOpenChange={setEditing}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
