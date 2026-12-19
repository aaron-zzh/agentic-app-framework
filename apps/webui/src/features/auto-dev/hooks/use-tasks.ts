/**
 * 开发任务的查询、创建与状态操作
 * @author AaronZZH & Kiro
 */

"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { autoDevApi } from "@/lib/api/rest/auto-dev/api"
import type { DevTask, PlanInput, TaskSaveInput } from "@/lib/api/rest/auto-dev/types"
import { autoDevKeys } from "./query-keys"

export function useTasks(projectId: number) {
  return useQuery({
    queryKey: autoDevKeys.tasks(projectId),
    queryFn: () => autoDevApi.tasks(projectId)
  })
}

export function useTask(id: number) {
  return useQuery({ queryKey: autoDevKeys.task(id), queryFn: () => autoDevApi.task(id) })
}

/** 任务有变化后，让列表和详情都重新读取 */
function useInvalidateTasks() {
  const queryClient = useQueryClient()
  return (task?: DevTask) => {
    queryClient.invalidateQueries({ queryKey: autoDevKeys.tasksAll })
    if (task) {
      queryClient.setQueryData(autoDevKeys.task(task.id), task)
    }
  }
}

export function useCreateTask(projectId: number) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: (input: TaskSaveInput) => autoDevApi.createTask(projectId, input),
    onSuccess: (task) => {
      toast.success("任务草稿已创建")
      invalidate(task)
    }
  })
}

export function useUpdateTask(id: number) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: (input: TaskSaveInput) => autoDevApi.updateTask(id, input),
    onSuccess: (task) => {
      toast.success("任务已保存")
      invalidate(task)
    }
  })
}

export function useSubmitPlan(projectId: number) {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: (input: PlanInput) => autoDevApi.plan(projectId, input),
    onSuccess: (task) => {
      toast.success("规划任务已提交")
      invalidate(task)
    }
  })
}

/** 任务的状态操作：确认、取消、重试、批准、退回 */
export function useTaskActions(id: number) {
  const invalidate = useInvalidateTasks()
  const options = (message: string) => ({
    onSuccess: (task: DevTask) => {
      toast.success(message)
      invalidate(task)
    }
  })
  const start = useMutation({
    mutationFn: () => autoDevApi.startTask(id),
    ...options("任务已就绪")
  })
  const cancel = useMutation({
    mutationFn: () => autoDevApi.cancelTask(id),
    ...options("任务已取消")
  })
  const retry = useMutation({
    mutationFn: () => autoDevApi.retryTask(id),
    ...options("任务已重新就绪")
  })
  const approve = useMutation({
    mutationFn: () => autoDevApi.approveTask(id),
    ...options("已批准并合并")
  })
  const reject = useMutation({
    mutationFn: (reason: string) => autoDevApi.rejectTask(id, reason),
    ...options("任务已退回")
  })
  return { start, cancel, retry, approve, reject }
}

/** 草稿任务批量确认，规划产出的草稿一次放行 */
export function useStartTasks() {
  const invalidate = useInvalidateTasks()
  return useMutation({
    mutationFn: async (ids: number[]) => {
      for (const id of ids) {
        await autoDevApi.startTask(id)
      }
    },
    onSuccess: () => {
      toast.success("草稿已全部确认")
      invalidate()
    }
  })
}

/** 改动的 diff，只在需要时读取 */
export function useTaskDiff(id: number, enabled: boolean) {
  return useQuery({
    queryKey: autoDevKeys.diff(id),
    queryFn: () => autoDevApi.diff(id),
    enabled,
    retry: false
  })
}
