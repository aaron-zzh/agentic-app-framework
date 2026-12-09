/**
 * 3D 模型资产类型（AAF-133）：与后端 AssetModelVO、AssetKnowledgeBindingVO、AssetKnowledgeProfileVO 对齐。
 * @author AaronZZH & Kiro
 */

import type { KnowledgeDocumentStatus } from "./knowledge"

/** 三维坐标 [x, y, z]。 */
export type Vec3Tuple = [number, number, number]

/** 3D 资产概要（AAF-131 #13109）：后端解析 glTF 生成，只供列表与预览展示。 */
export interface ModelAssetProfile {
  /** 文件格式：glb 或 gltf。 */
  format: string
  parts: number
  materials: number
  animations: number
  expressions: number
  bones: number
  triangles: number
  /** 模型根空间包围盒最小点；无网格时为 null。 */
  bboxMin: Vec3Tuple | null
  /** 模型根空间包围盒最大点；无网格时为 null。 */
  bboxMax: Vec3Tuple | null
  /** 动画名 → 被驱动的部件节点名（清洗后，模型内重名追加 #下标）。 */
  animationDrivenParts: Record<string, string[]>
  /** 表情名（清洗后，按小写去重），按首次出现顺序。 */
  expressionNames: string[]
  /** 部件节点，按节点下标顺序（AAF-133 D23）；旧版概要缺此项 */
  partNodes?: ModelPartNode[] | null
  /** 材质名（清洗后），按材质下标顺序；旧版概要缺此项 */
  materialNames?: string[] | null
}

/** 部件节点：parent 为上级部件名，顶层部件为 null。 */
export interface ModelPartNode {
  name: string
  parent: string | null
  materials: string[]
}

/**
 * 3D 场景配置（AAF-133 D22）：parts、materials、animations、expressions 的键为模型中的原名；
 * name 缺失时显示原名。
 */
export interface AssetSceneConfig {
  parts: Record<string, AssetScenePartConfig>
  materials: Record<string, { name?: string; category?: string; description?: string }>
  animations: Record<string, { name?: string; loop: boolean; holdOnFinish: boolean }>
  expressions: Record<string, { name?: string }>
  suppliers: Record<string, { name?: string; region?: string }>
  assemblies: Record<string, { name?: string }>
}

/** 部件配置：parent 引用 parts 的键（覆盖解析推算的上级部件）；supplier、assembly 引用 suppliers、assemblies 的键。 */
export interface AssetScenePartConfig {
  name?: string
  parent?: string
  supplier?: string
  assembly?: string
  version?: string
  replaces?: string[]
  description?: string
}

/** 解析状态：字典 asset_parse_status。 */
export type AssetParseStatus = "PARSED" | "FAILED"

/** 关系字段回显值。 */
export type AssetResourceRef = {
  id: number | string
  label: string
}

/** 资产在一个知识库中的派生文档绑定。 */
export type AssetKnowledgeBinding = {
  knowledgeBaseId: number
  /** 知识库名称；操作者无读权限时为 null */
  knowledgeBaseName: string | null
  documentId: number | null
  status: KnowledgeDocumentStatus | null
  errorMessage: string | null
  /** 派生文档修订落后于资产当前修订（无写权限未重入库，D13） */
  stale: boolean
  updateTime: string | null
}

/**
 * 3D 模型资产记录。knowledgeBaseIds、knowledgeBindings、parent、knowledgeBases 仅详情填写；
 * warnings 只在写操作响应中出现。
 */
export type AssetModel = {
  id: number | string
  stableId: string
  version: number
  name: string
  description: string | null
  tags: string[] | null
  fileName: string | null
  format: string | null
  fileSize: number | null
  contentHash: string | null
  profile: ModelAssetProfile | null
  /** 3D 场景配置；更新时为完整目标值 */
  sceneConfig: AssetSceneConfig | null
  partCount: number | null
  materialCount: number | null
  animationCount: number | null
  boneCount: number | null
  parseStatus: AssetParseStatus
  parseMessage: string | null
  derivedRevision: number | null
  parentId: number | string | null
  parentName: string | null
  parent: AssetResourceRef | null
  mountNode: string | null
  /** 挂载节点是否属于父模型当前节点名；无挂载节点时为 null */
  mountNodeValid: boolean | null
  syncStatus: string | null
  knowledgeBaseIds: number[] | null
  knowledgeBases: AssetResourceRef[] | null
  knowledgeBindings: AssetKnowledgeBinding[] | null
  warnings: string[] | null
  createTime: string
  updateTime: string
}

/** 知识库卡片：派生文档对应的资产概要。 */
export interface AssetKnowledgeProfile {
  documentId: number
  assetStableId: string
  name: string
  /** GLB / GLTF */
  format: string
  /** 资产从未解析成功时为 null */
  profile: ModelAssetProfile | null
  /** 3D 场景配置；中文名缺失时显示原名 */
  sceneConfig: AssetSceneConfig | null
}
