/**
 * AIGC 品牌/IP 稳定身份与版本 API。
 * @author AaronZZH & Kiro
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { PageResult } from "../../../types"
import { backendApi } from "../../backend-client"
import type { AigcPageParams } from "./configuration"

export type AigcBrandProfileKind = "enterprise" | "sub_brand" | "product_line" | "personal_ip"

export interface AigcBrandProfile {
  id: number
  version: number
  name: string
  kind: AigcBrandProfileKind
  industry?: string
  currentVersionId?: number
  status: string
  createTime: string
  updateTime: string
}

/**
 * 品牌版本 rules 约定键；其余键保留为扩展规则。
 * - defaultStyleSnippetId：默认视觉风格片段 ID
 * - defaultCta：默认行动号召文案
 */
export interface AigcBrandRules {
  [key: string]: unknown
  defaultStyleSnippetId?: number
  defaultCta?: string
}

export interface AigcBrandProfileVersion {
  id: number
  version: number
  brandProfileId: number
  versionNo: number
  positioning?: string
  audience?: string
  toneOfVoice?: string
  visualStyle?: string
  disclaimer?: string
  forbiddenItems?: string
  rules?: AigcBrandRules
  status: string
  mediaVersionIds: number[]
  documentVersionIds: number[]
  /** 引用文档的标题与所属文档；无访问权或已删除时 documentId、title 为 null */
  documents?: AigcBrandProfileDocumentRef[]
  /** 品牌 Logo 图片的 MediaVersion ID */
  logoMediaVersionId?: number | null
  createTime: string
}

export interface AigcBrandProfileDocumentRef {
  documentId: number | null
  documentVersionId: number
  title: string | null
  role: string
}

export interface AigcBrandProfileSelection {
  profileId: number
  versionId: number
  name: string
  systemPrompt: string
}

export function createAigcBrandSystemPrompt(
  profile: AigcBrandProfile,
  version: AigcBrandProfileVersion
): string {
  const rules: [string, string | undefined][] = [
    ["品牌定位", version.positioning],
    ["目标受众", version.audience],
    ["表达语气", version.toneOfVoice],
    ["视觉风格", version.visualStyle],
    ["必要声明", version.disclaimer],
    ["禁用项", version.forbiddenItems]
  ]
  const populatedRules = rules.filter((entry): entry is [string, string] =>
    Boolean(entry[1]?.trim())
  )
  const serializedRules = version.rules ? JSON.stringify(version.rules) : undefined

  return [
    `请严格遵循已发布的品牌资料「${profile.name}」第 ${version.versionNo} 版：`,
    ...populatedRules.map(([label, value]) => `- ${label}：${value.trim()}`),
    ...(serializedRules && serializedRules !== "{}" ? [`- 其他品牌规则：${serializedRules}`] : [])
  ].join("\n")
}

export function mergeAigcSystemPrompts(
  ...prompts: Array<string | null | undefined>
): string | undefined {
  const resolved = prompts.filter((prompt): prompt is string => Boolean(prompt?.trim()))
  return resolved.length > 0 ? resolved.join("\n\n") : undefined
}

export interface AigcBrandProfileCreateInput {
  name: string
  kind: AigcBrandProfileKind
  industry?: string
  status: string
}

export interface AigcBrandProfileUpdateInput {
  name?: string
  kind?: AigcBrandProfileKind
  industry?: string
  currentVersionId?: number | null
  status?: string
  expectedVersion: number
}

export interface AigcBrandProfileVersionCreateInput {
  expectedProfileVersion: number
  positioning?: string
  audience?: string
  toneOfVoice?: string
  visualStyle?: string
  disclaimer?: string
  forbiddenItems?: string
  rules?: AigcBrandRules
  mediaVersionIds?: number[]
  documentVersionIds?: number[]
  logoMediaVersionId?: number | null
}

export interface AigcBrandProfileVersionPublishInput {
  profileId: number
  versionId: number
  expectedProfileVersion: number
  expectedVersion: number
}

export interface AigcBrandDraftingInput {
  /** 产品服务资料的文档版本 ID，1~10 个 */
  documentVersionIds: number[]
  /** 幂等请求 ID，每次点击生成一个，≤64 字符 */
  requestId: string
}

export interface AigcBrandDraftingTask {
  /** canonical Assistant Task ID，用 useTaskDetails 读取状态与结果 */
  taskId: string
}

/** 资料起草任务结果中可回填到品牌版本表单的字段 */
export interface AigcBrandDraft {
  positioning?: string
  audience?: string
  toneOfVoice?: string
  visualStyle?: string
  disclaimer?: string
  forbiddenItems?: string
  defaultCta?: string
}

const BRAND_DRAFT_KEYS = [
  "positioning",
  "audience",
  "toneOfVoice",
  "visualStyle",
  "disclaimer",
  "forbiddenItems",
  "defaultCta"
] as const satisfies readonly (keyof AigcBrandDraft)[]

/**
 * 解析资料起草任务的 rootResult.result：期望单个 JSON 对象，容忍 ```json 代码围栏。
 * 无法解析或不是对象时返回 null；只保留约定键中的非空字符串。
 */
export function parseAigcBrandDraft(result: string): AigcBrandDraft | null {
  const fenced = result.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  const text = fenced?.[1] ?? result.trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  const draft: AigcBrandDraft = {}
  for (const key of BRAND_DRAFT_KEYS) {
    const value = record[key]
    if (typeof value === "string" && value.trim()) draft[key] = value.trim()
  }
  return draft
}

export const aigcBrandApi = {
  profiles: (params: AigcPageParams = {}) =>
    backendApi.get<PageResult<AigcBrandProfile>>("/aigc/brand-profiles", {
      params: { pageNo: 1, pageSize: 200, ...params }
    }),
  profile: (id: number) => backendApi.get<AigcBrandProfile>(`/aigc/brand-profiles/${id}`),
  versions: (id: number) =>
    backendApi.get<AigcBrandProfileVersion[]>(`/aigc/brand-profiles/${id}/versions`),
  create: (data: AigcBrandProfileCreateInput) =>
    backendApi.post<AigcBrandProfile>("/aigc/brand-profiles", data),
  update: (id: number, data: AigcBrandProfileUpdateInput) =>
    backendApi.put<AigcBrandProfile>(`/aigc/brand-profiles/${id}`, data),
  createVersion: (profileId: number, data: AigcBrandProfileVersionCreateInput) =>
    backendApi.post<AigcBrandProfileVersion>(`/aigc/brand-profiles/${profileId}/versions`, data),
  publishVersion: (input: AigcBrandProfileVersionPublishInput) =>
    backendApi.post<AigcBrandProfileVersion>(
      `/aigc/brand-profiles/${input.profileId}/versions/${input.versionId}/publish`,
      {
        expectedProfileVersion: input.expectedProfileVersion,
        expectedVersion: input.expectedVersion
      }
    ),
  startDrafting: (profileId: number, data: AigcBrandDraftingInput) =>
    backendApi.post<AigcBrandDraftingTask>(
      `/aigc/brand-profiles/${profileId}/drafting-tasks`,
      data
    ),
  delete: (id: number) => backendApi.delete<void>(`/aigc/brand-profiles/${id}`)
}

export const aigcBrandKeys = {
  all: ["aigc.brand"] as const,
  profiles: (params: AigcPageParams) => ["aigc.brand", "profiles", params] as const,
  versions: (id: number) => ["aigc.brand", "profiles", id, "versions"] as const
}

export function useAigcBrandProfiles(params: AigcPageParams = {}) {
  return useQuery({
    queryKey: aigcBrandKeys.profiles(params),
    queryFn: () => aigcBrandApi.profiles(params)
  })
}

export function useAigcBrandVersions(id: number | null) {
  return useQuery({
    queryKey: aigcBrandKeys.versions(id ?? 0),
    queryFn: () => aigcBrandApi.versions(id as number),
    enabled: id !== null
  })
}

export function useCreateAigcBrandProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: aigcBrandApi.create,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aigcBrandKeys.all })
  })
}

export function useUpdateAigcBrandProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: number; data: AigcBrandProfileUpdateInput }) =>
      aigcBrandApi.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aigcBrandKeys.all })
  })
}

export function useDeleteAigcBrandProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: aigcBrandApi.delete,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aigcBrandKeys.all })
  })
}

export function useCreateAigcBrandVersion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      profileId,
      data
    }: {
      profileId: number
      data: AigcBrandProfileVersionCreateInput
    }) => aigcBrandApi.createVersion(profileId, data),
    onSuccess: (_version, input) => {
      queryClient.invalidateQueries({ queryKey: aigcBrandKeys.versions(input.profileId) })
      queryClient.invalidateQueries({ queryKey: aigcBrandKeys.all })
    }
  })
}

export function usePublishAigcBrandVersion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: aigcBrandApi.publishVersion,
    onSuccess: (_version, input) => {
      queryClient.invalidateQueries({ queryKey: aigcBrandKeys.versions(input.profileId) })
      queryClient.invalidateQueries({ queryKey: aigcBrandKeys.all })
    }
  })
}

/** 发起"根据资料起草品牌版本"任务；结果通过 useTaskDetails(taskId) 读取，不写入品牌缓存。 */
export function useStartAigcBrandDrafting() {
  return useMutation({
    mutationFn: ({ profileId, data }: { profileId: number; data: AigcBrandDraftingInput }) =>
      aigcBrandApi.startDrafting(profileId, data)
  })
}
