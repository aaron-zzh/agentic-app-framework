/**
 * 看板上的一张任务卡：序号、标题、类型、状态，以及依赖与阻塞原因
 * @author AaronZZH & Kiro
 */

import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import type { DevTask } from "@/lib/api/rest/auto-dev/types"
import { KIND_LABEL } from "../status"
import { TaskStatusBadge } from "./TaskStatusBadge"

interface TaskCardProps {
  task: DevTask
  /** 尚未合并的依赖任务序号，非空说明任务被依赖挡住了 */
  blockedBy: number[]
}

export function TaskCard({ task, blockedBy }: TaskCardProps) {
  return (
    <Link
      href={`/auto-dev/${task.projectId}/tasks/${task.id}`}
      className="block space-y-2 rounded-xl border bg-card px-3 py-3 transition-colors hover:bg-muted/50"
    >
      <div className="flex items-start gap-2">
        <span className="shrink-0 text-muted-foreground text-xs">#{task.seq}</span>
        <p className="min-w-0 flex-1 break-words font-medium text-sm">{task.title}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <TaskStatusBadge status={task.status} />
        <Badge variant="secondary">{KIND_LABEL[task.kind]}</Badge>
      </div>
      {blockedBy.length > 0 ? (
        <p className="text-amber-600 text-xs dark:text-amber-400">
          等待依赖 {blockedBy.map((seq) => `#${seq}`).join("、")} 合并
        </p>
      ) : null}
      {task.statusReason && (task.status === "FAILED" || task.status === "INTERRUPTED") ? (
        <p className="line-clamp-2 break-words text-red-600 text-xs dark:text-red-400">
          {task.statusReason}
        </p>
      ) : null}
    </Link>
  )
}
