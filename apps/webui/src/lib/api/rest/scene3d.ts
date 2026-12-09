/**
 * 3D 场景资产 API、类型与 TanStack Query Hook（AAF-130 #13011；AAF-133 #S5 改为读取资产）。
 *
 * 可选资产、场景清单与模型文件均来自后端 `/api/scene3d/assets`：资产模块按当前工作区内已解析资产组装清单，
 * 不满足条件（不存在、未解析、不属于当前工作区）一律 404。前端只经接口读取并由 TanStack Query 缓存，
 * 不复制到 Zustand。字段与后端 `SceneManifest` record 一一对应。
 *
 * @example
 * const { data: assets } = useSceneAssets()
 * const { data: manifest } = useSceneManifest(assetId)
 * const { data: blob } = useSceneAssetFile(assetId)
 *
 * @author AaronZZH & Kiro
 */

import { useQuery } from "@tanstack/react-query"
import { ApiError } from "@/lib/api/errors"
import { backendApi, backendClient } from "./backend-client"

/** 可选资产：父子关系用 `parentStableId` 表达，顶层资产为 null。 */
export interface SceneAssetSummary {
  stableId: string
  name: string
  parentStableId: string | null
}

/**
 * 部件：`key` 即模型网格节点名；`parent` 为最近祖先部件 key，顶层部件为 null（可有多个）。
 * 业务属性来自资产 scene_config，未配置时为 null 或空列表。
 */
export interface ScenePart {
  key: string
  name: string
  parent: string | null
  materials: string[]
  supplier: string | null
  assembly: string | null
  version: string | null
  /** 旧版本标识 `{key}@{version}` */
  replaces: string[]
  description: string | null
}

export interface SceneMaterial {
  key: string
  name: string
  category: string | null
  description: string | null
}

/** 动画：`loop` 决定是否循环；`holdOnFinish` 的非循环动画播完停在最后一帧；`drivesParts` 为随之运动的部件。 */
export interface SceneAnimation {
  key: string
  name: string
  loop: boolean
  holdOnFinish: boolean
  drivesParts: string[]
}

export interface SceneExpression {
  key: string
  name: string
}

export interface SceneSupplier {
  key: string
  name: string | null
  region: string | null
}

/** 总成：`parts` 由部件的 assembly 反查得到。 */
export interface SceneAssembly {
  key: string
  name: string | null
  parts: string[]
}

export interface SceneManifest {
  /** 资产 stable_id */
  assetId: string
  name: string
  /** 场景用模型文件接口地址；前端按 assetId 经 `useSceneAssetFile` 带鉴权读取 */
  model: string
  parts: ScenePart[]
  materials: SceneMaterial[]
  animations: SceneAnimation[]
  expressions: SceneExpression[]
  suppliers: SceneSupplier[]
  assemblies: SceneAssembly[]
}

const API_PATH = "/scene3d/assets"

export const scene3dKeys = {
  all: ["scene3d"] as const,
  assets: () => [...scene3dKeys.all, "assets"] as const,
  manifest: (assetId: string) => [...scene3dKeys.all, "manifest", assetId] as const,
  file: (assetId: string) => [...scene3dKeys.all, "file", assetId] as const
}

const assetPath = (assetId: string) => `${API_PATH}/${encodeURIComponent(assetId)}`

export const scene3dApi = {
  listAssets: () => backendApi.get<SceneAssetSummary[]>(API_PATH),
  // 404 由页面就地提示"资产不可用"，不弹全局错误
  getManifest: (assetId: string) =>
    backendApi.get<SceneManifest>(`${assetPath(assetId)}/manifest`, { showError: false }),
  /** 二进制流走原始 axios 通道，避免被 RestApiClient 的 ApiResult 解析劫持；错误由画布展示。 */
  getFile: (assetId: string) =>
    backendClient
      .get<Blob>(`${assetPath(assetId)}/file`, { responseType: "blob", showError: false })
      .then((response) => response.data)
}

/** 资产不存在、未解析或不属于当前工作区时，场景接口统一返回 404。 */
export function isSceneAssetUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.code === 404
}

/** 404 不重试，其余错误沿用全局重试策略（最多 3 次）。 */
function retryUnlessUnavailable(failureCount: number, error: unknown): boolean {
  if (isSceneAssetUnavailable(error)) return false
  if (error instanceof ApiError && (error.code === 401 || error.code === 403)) return false
  return failureCount < 3
}

/** 当前工作区可选资产列表（按更新时间倒序）。 */
export function useSceneAssets() {
  return useQuery({
    queryKey: scene3dKeys.assets(),
    queryFn: scene3dApi.listAssets
  })
}

/** 资产组装的场景清单；资产配置变化需重新进入页面或刷新后生效。 */
export function useSceneManifest(assetId: string | undefined) {
  return useQuery({
    queryKey: scene3dKeys.manifest(assetId ?? ""),
    queryFn: () => scene3dApi.getManifest(assetId ?? ""),
    enabled: assetId !== undefined && assetId !== "",
    retry: retryUnlessUnavailable
  })
}

/** 场景用模型文件：会话内不重复拉取，离开画布立即释放大文件。 */
export function useSceneAssetFile(assetId: string) {
  return useQuery({
    queryKey: scene3dKeys.file(assetId),
    queryFn: () => scene3dApi.getFile(assetId),
    enabled: assetId !== "",
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: retryUnlessUnavailable
  })
}
