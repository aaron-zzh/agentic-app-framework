/**
 * 任务会话时间线：把事件渲染成消息、推理、工具调用、授权、验证等条目
 * @author AaronZZH & Kiro
 */

"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { useDecidePermission } from "../hooks/use-task-events"
import { STATUS_META } from "../status"
import type { TimelineItem } from "../timeline"
import { AgentMessage } from "./agent/AgentMessage"
import { AgentPermission } from "./agent/AgentPermission"
import { AgentReasoning } from "./agent/AgentReasoning"
import { AgentToolCall } from "./agent/AgentToolCall"
import { AgentVerifyResult } from "./agent/AgentVerifyResult"

interface TaskTimelineProps {
  taskId: number
  items: TimelineItem[]
  loading: boolean
}

const STOP_REASON_LABEL: Record<string, string> = {
  end_turn: "正常结束",
  cancelled: "已取消",
  error: "出错"
}

function statusText(status: string): string {
  return STATUS_META[status as keyof typeof STATUS_META]?.label ?? status
}

function Divider({ children }: { children: React.ReactNode }) {
  return <p className="py-1 text-center text-muted-foreground text-xs">{children}</p>
}

export function TaskTimeline({ taskId, items, loading }: TaskTimelineProps) {
  const decide = useDecidePermission(taskId)
  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-10 w-1/2" />
      </div>
    )
  }
  if (items.length === 0) {
    return <p className="py-8 text-center text-muted-foreground text-sm">还没有记录</p>
  }
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const key = `${item.type}-${item.seq}`
        switch (item.type) {
          case "message":
            return <AgentMessage key={key} role={item.role} text={item.text} />
          case "thought":
            return <AgentReasoning key={key} text={item.text} />
          case "tool":
            return <AgentToolCall key={key} payload={item.payload} />
          case "permission":
            return (
              <AgentPermission
                key={key}
                payload={item.payload}
                submitting={decide.isPending}
                onDecide={(optionId) =>
                  decide.mutate({ permissionId: item.payload.permissionId, optionId })
                }
              />
            )
          case "verify":
            return <AgentVerifyResult key={key} payload={item.payload} />
          case "turn":
            return (
              <Divider key={key}>
                本轮{STOP_REASON_LABEL[item.stopReason] ?? item.stopReason}
              </Divider>
            )
          case "merge":
            return (
              <Divider key={key}>
                {item.payload.merged
                  ? "已合并到集成分支"
                  : `合并冲突：${item.payload.conflictFiles.join("、")}`}
              </Divider>
            )
          case "status":
            return (
              <Divider key={key}>
                {statusText(item.status)}
                {item.reason ? ` · ${item.reason}` : ""}
              </Divider>
            )
          default:
            return null
        }
      })}
    </div>
  )
}
