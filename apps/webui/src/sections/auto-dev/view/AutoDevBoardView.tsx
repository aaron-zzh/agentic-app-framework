/**
 * 项目任务看板：任务按状态分组，提交需求或新建任务
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft, ListPlus, Plus } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { PlanDialog } from "@/features/auto-dev/components/PlanDialog"
import { TaskBoard } from "@/features/auto-dev/components/TaskBoard"
import { TaskFormDialog } from "@/features/auto-dev/components/TaskFormDialog"
import { useProjectStream } from "@/features/auto-dev/hooks/use-project-stream"
import { useProject } from "@/features/auto-dev/hooks/use-projects"
import { useTasks } from "@/features/auto-dev/hooks/use-tasks"

interface AutoDevBoardViewProps {
  projectId: number
}

export function AutoDevBoardView({ projectId }: AutoDevBoardViewProps) {
  const router = useRouter()
  const project = useProject(projectId)
  const tasks = useTasks(projectId)
  const pending = useProjectStream(projectId)
  const [planning, setPlanning] = useState(false)
  const [creating, setCreating] = useState(false)

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-4 py-4">
      <Link
        href="/auto-dev"
        className="inline-flex items-center gap-1 text-muted-foreground text-sm"
      >
        <ChevronLeft className="size-4" />
        全部项目
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold text-xl">{project.data?.name ?? "项目"}</h1>
          <p className="break-all text-muted-foreground text-xs">{project.data?.rootPath}</p>
        </div>
        {pending > 0 ? (
          <Badge className="bg-amber-500 text-white">{pending} 个授权待处理</Badge>
        ) : null}
      </div>

      <div className="flex gap-2">
        <Button className="h-10 flex-1 sm:flex-none" onClick={() => setPlanning(true)}>
          <ListPlus />
          提交需求
        </Button>
        <Button
          variant="outline"
          className="h-10 flex-1 sm:flex-none"
          onClick={() => setCreating(true)}
        >
          <Plus />
          新建任务
        </Button>
      </div>

      {tasks.isLoading ? <Skeleton className="h-40 w-full" /> : null}
      {tasks.isError ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
          任务读取失败
        </p>
      ) : null}
      {tasks.data ? <TaskBoard tasks={tasks.data} /> : null}

      {planning ? (
        <PlanDialog
          projectId={projectId}
          open
          onOpenChange={setPlanning}
          onCreated={(taskId) => router.push(`/auto-dev/${projectId}/tasks/${taskId}`)}
        />
      ) : null}
      {creating ? (
        <TaskFormDialog
          projectId={projectId}
          tasks={tasks.data ?? []}
          open
          onOpenChange={setCreating}
        />
      ) : null}
    </div>
  )
}
