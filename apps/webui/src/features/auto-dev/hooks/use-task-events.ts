/**
 * 任务事件：先整体读取，再订阅 SSE 续传，实时事件合并进查询缓存。
 *
 * 工具调用行更新时序号不变，实时流只会推一条带 toolCallId 的状态通知，所以收到后整体重读。
 * 任务状态变化（不带 toolCallId 的状态事件）让任务详情和列表失效。事件内容不写入 Zustand。
 * @author AaronZZH & Kiro
 */

"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { autoDevApi, fetchAllTaskEvents } from "@/lib/api/rest/auto-dev/api"
import { TASK_EVENT_KINDS, type TaskEvent } from "@/lib/api/rest/auto-dev/types"
import { buildTimeline, mergeEvent } from "../timeline"
import { autoDevKeys } from "./query-keys"
import { useEventSource } from "./use-event-source"

function isTaskEvent(value: unknown): value is TaskEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { seq?: unknown }).seq === "number" &&
    typeof (value as { kind?: unknown }).kind === "string"
  )
}

function lastSeq(events: readonly TaskEvent[]): number {
  return events.length === 0 ? 0 : events[events.length - 1].seq
}

export function useTaskEvents(taskId: number) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: autoDevKeys.events(taskId),
    queryFn: () => fetchAllTaskEvents(taskId)
  })

  // 订阅起点只在首次读取完成时确定一次，之后连接保持不变，断线续传交给浏览器的 Last-Event-ID
  const [startSeq, setStartSeq] = useState<number | null>(null)
  useEffect(() => {
    if (query.isSuccess) {
      setStartSeq((current) => current ?? lastSeq(query.data))
    }
  }, [query.isSuccess, query.data])

  useEventSource(
    startSeq === null ? null : autoDevApi.taskStreamPath(taskId, startSeq),
    TASK_EVENT_KINDS,
    (_name, data) => {
      if (!isTaskEvent(data)) {
        return
      }
      if (data.kind === "STATUS") {
        queryClient.invalidateQueries({ queryKey: autoDevKeys.task(taskId) })
        queryClient.invalidateQueries({ queryKey: autoDevKeys.tasksAll })
        if (data.payload.toolCallId) {
          queryClient.invalidateQueries({ queryKey: autoDevKeys.events(taskId) })
          return
        }
      }
      queryClient.setQueryData<TaskEvent[]>(autoDevKeys.events(taskId), (old) =>
        mergeEvent(old ?? [], data)
      )
    }
  )

  const timeline = useMemo(() => buildTimeline(query.data ?? []), [query.data])
  return { ...query, timeline }
}

/** 回应待处理的授权请求，只能选一次性的允许或拒绝 */
export function useDecidePermission(taskId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ permissionId, optionId }: { permissionId: number; optionId: string }) =>
      autoDevApi.decidePermission(permissionId, optionId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: autoDevKeys.events(taskId) })
      queryClient.invalidateQueries({ queryKey: autoDevKeys.task(taskId) })
    },
    onError: () => toast.error("授权回应失败，请求可能已被处理")
  })
}
