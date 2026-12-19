/**
 * 任务状态徽标
 * @author AaronZZH & Kiro
 */

import { Badge } from "@/components/ui/badge"
import type { TaskStatus } from "@/lib/api/rest/auto-dev/types"
import { cn } from "@/lib/utils/cn"
import { STATUS_META, TONE_CLASS } from "../status"

interface TaskStatusBadgeProps {
  status: TaskStatus
  className?: string
}

export function TaskStatusBadge({ status, className }: TaskStatusBadgeProps) {
  const meta = STATUS_META[status]
  return (
    <Badge variant="outline" className={cn(TONE_CLASS[meta.tone], className)}>
      {meta.label}
    </Badge>
  )
}
