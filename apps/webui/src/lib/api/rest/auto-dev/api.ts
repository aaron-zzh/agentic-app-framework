/**
 * 本地自动化开发 API 客户端（对接 /api/autodev）
 * @author AaronZZH & Kiro
 */

import { backendApi } from "../backend-client"
import type {
  DevProject,
  DevTask,
  PlanInput,
  ProjectCreateInput,
  TaskEvent,
  TaskSaveInput
} from "./types"

const BASE = "/autodev"

/** 一次拉取事件的条数，后端上限 500 */
export const EVENT_PAGE_SIZE = 500

export const autoDevApi = {
  projects: () => backendApi.get<DevProject[]>(`${BASE}/projects`),
  project: (id: number) => backendApi.get<DevProject>(`${BASE}/projects/${id}`),
  createProject: (input: ProjectCreateInput) =>
    backendApi.post<DevProject>(`${BASE}/projects`, input),

  tasks: (projectId: number) => backendApi.get<DevTask[]>(`${BASE}/projects/${projectId}/tasks`),
  task: (id: number) => backendApi.get<DevTask>(`${BASE}/tasks/${id}`),
  createTask: (projectId: number, input: TaskSaveInput) =>
    backendApi.post<DevTask>(`${BASE}/projects/${projectId}/tasks`, input),
  updateTask: (id: number, input: TaskSaveInput) =>
    backendApi.put<DevTask>(`${BASE}/tasks/${id}`, input),
  plan: (projectId: number, input: PlanInput) =>
    backendApi.post<DevTask>(`${BASE}/projects/${projectId}/plan`, input),

  startTask: (id: number) => backendApi.post<DevTask>(`${BASE}/tasks/${id}/start`),
  cancelTask: (id: number) => backendApi.post<DevTask>(`${BASE}/tasks/${id}/cancel`),
  retryTask: (id: number) => backendApi.post<DevTask>(`${BASE}/tasks/${id}/retry`),
  approveTask: (id: number) => backendApi.post<DevTask>(`${BASE}/tasks/${id}/approve`),
  rejectTask: (id: number, reason: string) =>
    backendApi.post<DevTask>(`${BASE}/tasks/${id}/reject`, { reason }),

  diff: (id: number) => backendApi.get<string>(`${BASE}/tasks/${id}/diff`),
  events: (id: number, afterSeq: number) =>
    backendApi.get<TaskEvent[]>(
      `${BASE}/tasks/${id}/events?afterSeq=${afterSeq}&limit=${EVENT_PAGE_SIZE}`
    ),

  decidePermission: (permissionId: number, optionId: string) =>
    backendApi.post<void>(`${BASE}/permissions/${permissionId}/decision`, { optionId }),

  taskStreamPath: (id: number, afterSeq: number) =>
    `${BASE}/tasks/${id}/stream?afterSeq=${afterSeq}`,
  projectStreamPath: (projectId: number) => `${BASE}/projects/${projectId}/stream`
}

/** 拉取任务的全部事件。工具调用行更新后序号不变，所以更新只能靠整体重读 */
export async function fetchAllTaskEvents(taskId: number): Promise<TaskEvent[]> {
  const all: TaskEvent[] = []
  let afterSeq = 0
  for (;;) {
    const page = await autoDevApi.events(taskId, afterSeq)
    all.push(...page)
    if (page.length < EVENT_PAGE_SIZE) {
      return all
    }
    afterSeq = page[page.length - 1].seq
  }
}
