/**
 * AIGC 动作与 ExecutionRun API。
 * @author AaronZZH & Kiro
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { PageResult } from "../../../types"
import { backendApi } from "../../backend-client"
import { aigcProjectKeys, invalidateAigcProject } from "./project"

export type AigcExecutionStatus =
  | "PENDING_BIND"
  | "PENDING"
  | "RUNNING"
  | "PARTIALLY_SUCCEEDED"
  | "SUCCEEDED"
  | "FAILED"
  | "CANCELED"
export type AigcExecutionTargetType = "AGENT" | "TOOL" | "WORKFLOW" | "UNRESOLVED"
export type AigcExecutionRunKind = "ACTIVITY" | "ORCHESTRATION"

export interface AigcActionOption {
  actionKey: string
  label: string
  targetType: AigcExecutionTargetType
  confirmationRequired: boolean
  estimatedCredits?: number
  applicableObjectTypes: string[]
}

export interface AigcActionCommand {
  objectId?: number
  actionKey: string
  prompt?: string
  requestedModelId?: string
  actionArguments?: Record<string, unknown>
  attachmentMediaVersionIds?: number[]
  selectedProjectObjectIds?: number[]
  expectedProjectVersion: number
  expectedGraphRevision: number
  confirmed?: boolean
  idempotencyKey: string
}

/** 动作最终提示词预览请求：只组装不执行，不产生 Run 与扣费。 */
export interface AigcActionPreviewInput {
  objectId: number
  actionKey: string
  prompt?: string
  actionArguments?: Record<string, unknown>
  attachmentMediaVersionIds?: number[]
}

/** 动作最终提示词预览结果；finalPrompt 为实际提交给模型的提示词。 */
export interface AigcActionPreview {
  prompt: string
  promptAppendix: string | null
  finalPrompt: string
  actionArguments: Record<string, unknown>
  attachmentMediaVersionIds: number[]
}

export interface AigcExecutionRun {
  id: number
  projectId: number
  objectId?: number
  parentExecutionRunId?: number
  rootExecutionRunId?: number
  retryOfExecutionRunId?: number
  runKind: AigcExecutionRunKind
  workflowNodeKey?: string
  executionSubmissionId: number
  executionReservationId: number
  targetGraphRevision: number
  frozenProjectObjectIds: number[]
  effectiveInput: Record<string, unknown>
  bindingVersionId?: number
  actionKey: string
  targetType: AigcExecutionTargetType
  targetRef?: string
  status: AigcExecutionStatus
  generationMode?: string
  roleProfileCode?: string
  selectedModelVersion?: string
  outputPayload?: Record<string, unknown>
  taskIds: number[]
  costCredits?: number
  retryCount: number
  errorMessage?: string
  startTime?: string
  endTime?: string
  createTime: string
}

export interface AigcExecutionRunView {
  id: number
  projectId: number
  projectObjectId?: number
  parentExecutionRunId?: number
  rootExecutionRunId?: number
  retryOfExecutionRunId?: number
  runKind: string
  workflowNodeKey?: string
  executionSubmissionId: number
  executionReservationId: number
  targetGraphRevision: number
  frozenProjectObjectIds: number[]
  effectiveInput: Record<string, unknown>
  bindingVersionId?: number
  actionKey: string
  targetType: string
  targetRef?: string
  status: AigcExecutionStatus
  taskIds: number[]
  candidateObjectVersionIds: number[]
  candidateMediaVersionIds: number[]
  runtimeTraceId?: string
  runtimeRunId?: string
  output?: string
  creditCost?: number
}

export interface AigcExecutionRunTreeView {
  root: AigcExecutionRunView
  descendants: AigcExecutionRunView[]
}

export interface AigcExecutionRunParams {
  pageNo?: number
  pageSize?: number
  projectId?: number
  objectId?: number
  status?: AigcExecutionStatus
  rootOnly?: boolean
}

export const aigcExecutionApi = {
  actions: (projectId: number) =>
    backendApi.get<AigcActionOption[]>(`/aigc/projects/${projectId}/actions`),
  execute: (projectId: number, data: AigcActionCommand) =>
    backendApi.post<AigcExecutionRunView>(`/aigc/projects/${projectId}/actions`, data, {
      showError: false
    }),
  /** 业务错误（如页面规划缺资料、规划未采用）由调用方内联展示，不弹全局提示。 */
  preview: (projectId: number, data: AigcActionPreviewInput) =>
    backendApi.post<AigcActionPreview>(`/aigc/projects/${projectId}/actions/_preview`, data, {
      showError: false
    }),
  runs: (params: AigcExecutionRunParams = {}) =>
    backendApi.get<PageResult<AigcExecutionRun>>("/aigc/execution-runs", {
      params: { pageNo: 1, pageSize: 20, ...params }
    }),
  tree: (id: number) => backendApi.get<AigcExecutionRunTreeView>(`/aigc/execution-runs/${id}/tree`),
  cancel: (id: number, reason?: string) =>
    backendApi.post<AigcExecutionRunView>(`/aigc/execution-runs/${id}/_cancel`, undefined, {
      params: { reason }
    }),
  retry: (id: number, idempotencyKey: string) =>
    backendApi.post<AigcExecutionRunView>(`/aigc/execution-runs/${id}/_retry`, undefined, {
      params: { idempotencyKey }
    })
}

export const aigcExecutionKeys = {
  all: ["aigc.execution"] as const,
  actions: (projectId: number) => ["aigc.execution", "actions", projectId] as const,
  preview: (projectId: number, input: AigcActionPreviewInput) =>
    ["aigc.execution", "preview", projectId, input] as const,
  runs: (params: AigcExecutionRunParams) => ["aigc.execution", "runs", params] as const,
  tree: (rootRunId: number) => ["aigc.execution", "tree", rootRunId] as const
}

export function useAigcProjectActions(projectId: number | null) {
  return useQuery({
    queryKey: aigcExecutionKeys.actions(projectId ?? 0),
    queryFn: () => aigcExecutionApi.actions(projectId as number),
    enabled: projectId !== null
  })
}

/** 预览动作最终提示词；input 为 null 时不请求。业务错误不重试，直接交给调用方展示。 */
export function useAigcActionPreview(
  projectId: number | null,
  input: AigcActionPreviewInput | null
) {
  return useQuery({
    queryKey: aigcExecutionKeys.preview(projectId ?? 0, input ?? { objectId: 0, actionKey: "" }),
    queryFn: () => aigcExecutionApi.preview(projectId as number, input as AigcActionPreviewInput),
    enabled: projectId !== null && input !== null,
    retry: false
  })
}

export function useAigcExecutionRuns(params: AigcExecutionRunParams = {}, enabled = true) {
  return useQuery({
    queryKey: aigcExecutionKeys.runs(params),
    queryFn: () => aigcExecutionApi.runs(params),
    enabled
  })
}

/** 仅在用户展开单个 root 时加载完整 RunTree，避免列表首屏 1+N。 */
export function useAigcExecutionRunTree(rootRunId: number, enabled = true) {
  return useQuery({
    queryKey: aigcExecutionKeys.tree(rootRunId),
    queryFn: () => aigcExecutionApi.tree(rootRunId),
    enabled
  })
}

export function invalidateAigcExecution(
  queryClient: ReturnType<typeof useQueryClient>,
  projectId: number,
  objectId?: number
) {
  queryClient.invalidateQueries({ queryKey: aigcExecutionKeys.all })
  queryClient.invalidateQueries({ queryKey: aigcProjectKeys.mediaRefs(projectId) })
  if (objectId !== undefined)
    queryClient.invalidateQueries({ queryKey: aigcProjectKeys.versions(projectId, objectId) })
  return invalidateAigcProject(queryClient, projectId)
}

export function useRunAigcAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ projectId, data }: { projectId: number; data: AigcActionCommand }) =>
      aigcExecutionApi.execute(projectId, data),
    onSuccess: (run) => invalidateAigcExecution(queryClient, run.projectId, run.projectObjectId)
  })
}
export function useCancelAigcExecutionRun() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: number; reason?: string }) =>
      aigcExecutionApi.cancel(id, reason),
    onSuccess: (run) => invalidateAigcExecution(queryClient, run.projectId, run.projectObjectId)
  })
}
export function useRetryAigcExecutionRun() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => aigcExecutionApi.retry(id, crypto.randomUUID()),
    onSuccess: (run) => invalidateAigcExecution(queryClient, run.projectId, run.projectObjectId)
  })
}
