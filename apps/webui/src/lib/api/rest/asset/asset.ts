/**
 * 3D 模型资产 API 客户端与 TanStack Query hooks（AAF-133 #13312）。
 *
 * 资产 CRUD 由实体引擎经 `asset.asset-model` 资源处理；本文件只封装 CRUD 之外的读取：
 * 管理后台模型文件、知识库侧模型文件与概要批量（知识库读权限校验在后端完成）。
 *
 * @example
 * const file = useAssetModelFile(assetId)
 * const url = useModelBlobUrl(file.data)
 *
 * @author AaronZZH & Kiro
 */

import { type QueryClient, useQuery } from "@tanstack/react-query"
import type { AssetKnowledgeProfile, AssetModel } from "@/lib/types/asset"
import { backendApi, backendClient } from "../backend-client"
import { type CrudResource, crudDetailKey, fetchRecord } from "../crud"
import { knowledgeKeys } from "../knowledge/knowledge"

const API_PATH = "/asset/models"
type AssetResourceId = string | number

/** 二进制流走原始 axios 通道，避免被 RestApiClient 的 ApiResult 解析劫持；错误由调用方展示。 */
function fetchModelBlob(path: string): Promise<Blob> {
  return backendClient
    .get<Blob>(path, { responseType: "blob", showError: false })
    .then((response) => response.data)
}

export const assetApi = {
  /** 管理后台预览：资产当前模型文件。 */
  modelFile: (id: AssetResourceId) => fetchModelBlob(`${API_PATH}/${id}/file`),

  /** 知识库侧预览：派生文档对应的资产模型文件（按知识库读权限校验）。 */
  knowledgeModelFile: (knowledgeBaseId: AssetResourceId, documentId: number) =>
    fetchModelBlob(`${API_PATH}/knowledge/${knowledgeBaseId}/documents/${documentId}/file`),

  /** 知识库卡片概要批量：非派生、跨库或资产已删除的文档不在结果中。 */
  knowledgeProfiles: (knowledgeBaseId: AssetResourceId, documentIds: number[]) =>
    backendApi.get<AssetKnowledgeProfile[]>(
      `${API_PATH}/knowledge/${knowledgeBaseId}/profiles?documentIds=${documentIds.join(",")}`
    )
}

export const assetKeys = {
  all: ["asset-models"] as const,
  modelFile: (id: AssetResourceId) => ["asset-models", "file", String(id)] as const,
  knowledgeModelFile: (knowledgeBaseId: AssetResourceId, documentId: number) =>
    ["asset-models", "knowledge", String(knowledgeBaseId), "file", documentId] as const,
  knowledgeProfilesAll: ["asset-models", "knowledge-profiles"] as const,
  knowledgeProfiles: (knowledgeBaseId: AssetResourceId, documentIds: number[]) =>
    ["asset-models", "knowledge-profiles", String(knowledgeBaseId), documentIds] as const
}

/** 模型文件查询的公共配置：会话内不重复拉取，离开预览立即释放大文件。 */
const MODEL_FILE_QUERY = { staleTime: Number.POSITIVE_INFINITY, gcTime: 0, retry: false } as const

/** 派生文档待处理（0）或处理中（1）时轮询详情的间隔。 */
const SYNC_POLL_INTERVAL_MS = 5000

function hasPendingBinding(asset: AssetModel | null | undefined): boolean {
  return (asset?.knowledgeBindings ?? []).some(
    (binding) => binding.status === 0 || binding.status === 1
  )
}

/**
 * 资产详情（CRUD 详情 fieldSet=detail）：与实体引擎表单共用缓存键，写操作后随 CRUD 资源一起失效。
 * 任一知识库绑定待处理或处理中时每 5 秒刷新，全部结束后停止。
 */
export function useAssetModelDetail(resource: CrudResource<AssetModel>, id: string | undefined) {
  return useQuery({
    queryKey: crudDetailKey(resource, id, { fieldSet: "detail" }),
    queryFn: () => fetchRecord<AssetModel>(resource, id ?? "", { fieldSet: "detail" }),
    enabled: id !== undefined && id !== "",
    refetchInterval: (query) =>
      hasPendingBinding(query.state.data) ? SYNC_POLL_INTERVAL_MS : false
  })
}

/** 资产当前模型文件；文件替换后由资产写操作失效。 */
export function useAssetModelFile(id: AssetResourceId | undefined, enabled = true) {
  return useQuery({
    queryKey: assetKeys.modelFile(id ?? ""),
    queryFn: () => assetApi.modelFile(id ?? ""),
    enabled: enabled && id !== undefined && id !== "",
    ...MODEL_FILE_QUERY
  })
}

/** 知识库侧派生文档的模型文件；文档 id 随修订变化，只用文档列表当前返回的 id。 */
export function useAssetKnowledgeModelFile(
  knowledgeBaseId: AssetResourceId,
  documentId: number,
  enabled = true
) {
  return useQuery({
    queryKey: assetKeys.knowledgeModelFile(knowledgeBaseId, documentId),
    queryFn: () => assetApi.knowledgeModelFile(knowledgeBaseId, documentId),
    enabled: enabled && knowledgeBaseId !== "",
    // 无读权限（403）与资产已删或文档已更新（404）由知识库侧预览就地提示
    meta: { handlesForbidden: true },
    ...MODEL_FILE_QUERY
  })
}

/** 知识库卡片概要批量读取；documentIds 为空时不请求。 */
export function useAssetKnowledgeProfiles(knowledgeBaseId: AssetResourceId, documentIds: number[]) {
  return useQuery({
    queryKey: assetKeys.knowledgeProfiles(knowledgeBaseId, documentIds),
    queryFn: () => assetApi.knowledgeProfiles(knowledgeBaseId, documentIds),
    enabled: knowledgeBaseId !== "" && documentIds.length > 0
  })
}

/**
 * 资产写操作（保存、reparse、resync）成功后失效受影响的非 CRUD 查询：
 * 资产模型文件、知识库文档列表与知识库侧资产概要。资产 CRUD 查询由实体引擎按资源失效。
 */
export async function invalidateAssetRelatedQueries(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: assetKeys.all }),
    queryClient.invalidateQueries({
      predicate: (query) =>
        query.queryKey[0] === knowledgeKeys.all[0] && query.queryKey[2] === "documents"
    })
  ])
}
