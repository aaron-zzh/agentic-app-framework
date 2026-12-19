/**
 * 项目流：任务状态变化时让任务列表失效，并记录待处理的授权数量。
 * 数量由推送给出，放在查询缓存里，不进 Zustand。
 * @author AaronZZH & Kiro
 */

"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { autoDevApi } from "@/lib/api/rest/auto-dev/api"
import { autoDevKeys } from "./query-keys"
import { useEventSource } from "./use-event-source"

const STREAM_EVENTS = ["snapshot", "task"] as const

function pendingOf(data: unknown): number | null {
  const value = (data as { pendingPermissions?: unknown } | null)?.pendingPermissions
  return typeof value === "number" ? value : null
}

/** 订阅项目流，返回待处理的授权数量 */
export function useProjectStream(projectId: number): number {
  const queryClient = useQueryClient()
  useEventSource(autoDevApi.projectStreamPath(projectId), STREAM_EVENTS, (name, data) => {
    const pending = pendingOf(data)
    if (pending !== null) {
      queryClient.setQueryData(autoDevKeys.pending(projectId), pending)
    }
    if (name === "task") {
      queryClient.invalidateQueries({ queryKey: autoDevKeys.tasks(projectId) })
    }
  })
  // 数量完全由推送写入，没有对应的读取接口；初始值 0，连接后立即收到快照
  const { data } = useQuery({
    queryKey: autoDevKeys.pending(projectId),
    queryFn: () => 0,
    initialData: 0,
    staleTime: Number.POSITIVE_INFINITY
  })
  return data
}
