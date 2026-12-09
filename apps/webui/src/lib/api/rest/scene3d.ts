/**
 * 3D 场景清单 API、类型与 TanStack Query Hook（AAF-130 #13011）。
 *
 * 清单唯一来源为后端 `scene3d/{sceneId}/manifest.json`，前端只经接口读取并由 TanStack Query 缓存，
 * 不复制到 Zustand。字段与后端 `SceneManifest` record 一一对应。
 *
 * @example
 * const { data: manifest } = useSceneManifest("robot")
 *
 * @author AaronZZH & Kiro
 */

import { useQuery } from "@tanstack/react-query"
import { backendApi } from "./backend-client"

/** 部件：`node` 与模型网格节点名一致；`parent` 为 null 表示根部件；`replaces` 为旧版本标识 `{key}@{version}`。 */
export interface ScenePart {
  key: string
  name: string
  node: string
  parent: string | null
  materials: string[]
  supplier: string
  assembly: string
  version: string
  replaces: string[]
  description: string
}

export interface SceneMaterial {
  key: string
  name: string
  category: string
  description: string
}

/** 动画：`loop` 决定是否循环；`drivesParts` 为随之运动的部件。 */
export interface SceneAnimation {
  key: string
  name: string
  loop: boolean
  /** 非循环动画播完后停在最后一帧，不回到待机（如倒地、坐下）；缺省 false */
  holdOnFinish?: boolean
  bones: string[]
  drivesParts: string[]
}

export interface SceneExpression {
  key: string
  name: string
}

export interface SceneSupplier {
  key: string
  name: string
  region: string
}

export interface SceneAssembly {
  key: string
  name: string
  parts: string[]
}

export interface SceneManifest {
  sceneId: string
  name: string
  /** 模型静态资源路径，如 `/models/scene3d/robot/RobotExpressive.glb` */
  model: string
  parts: ScenePart[]
  materials: SceneMaterial[]
  animations: SceneAnimation[]
  expressions: SceneExpression[]
  suppliers: SceneSupplier[]
  assemblies: SceneAssembly[]
}

export const scene3dKeys = {
  all: ["scene3d"] as const,
  manifest: (sceneId: string) => [...scene3dKeys.all, "manifest", sceneId] as const
}

export const scene3dApi = {
  getManifest: (sceneId: string) =>
    backendApi.get<SceneManifest>(`/scene3d/scenes/${encodeURIComponent(sceneId)}/manifest`)
}

/** 读取场景清单；清单随版本发布变化，会话内视为静态数据。 */
export function useSceneManifest(sceneId: string) {
  return useQuery({
    queryKey: scene3dKeys.manifest(sceneId),
    queryFn: () => scene3dApi.getManifest(sceneId),
    enabled: sceneId.length > 0,
    staleTime: Number.POSITIVE_INFINITY
  })
}
