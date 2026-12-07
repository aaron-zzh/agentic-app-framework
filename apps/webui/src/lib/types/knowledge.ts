/**
 * 知识库相关类型定义
 * @author AaronZZH & Kiro
 */

/** 知识库启用状态。 */
export type KnowledgeBaseStatus = 0 | 1

/** 知识文档处理状态：待处理、处理中、已完成、失败。 */
export type KnowledgeDocumentStatus = 0 | 1 | 2 | 3

/** 知识文档文件类别筛选：3D 模型（glb/gltf）或其余文档；不传为全部。 */
export type KnowledgeDocumentFileCategory = "MODEL_3D" | "DOCUMENT"

/** 知识检索模式。 */
export type KnowledgeSearchMode = "vector" | "keyword" | "graph" | "hybrid"

/** 知识检索通道。 */
export type KnowledgeSearchChannel = "VECTOR" | "KEYWORD" | "GRAPH"

/** 知识库可见范围。 */
export type KnowledgeBaseVisibility = "PRIVATE" | "ORG" | "SYSTEM_PUBLIC"

/** 分块策略：auto 使用默认块大小与重叠，semantic 使用知识库自定义块大小与重叠。 */
export type KnowledgeChunkStrategy = "auto" | "semantic"

/** 社区检索模式：NONE 不使用、LOCAL 附加命中分块所属社区摘要、DRIFT 社区匹配加权。 */
export type KnowledgeCommunitySearchMode = "NONE" | "LOCAL" | "DRIFT"

/** 知识库。 */
export interface KnowledgeBase {
  id: number
  stableId: string
  name: string
  /** 知识库说明：用户填写，系统不会修改。 */
  description: string | null
  /** 涵盖主题：系统根据已入库文档自动生成，只读。 */
  aiSummary: string | null
  /** 涵盖主题最近更新时间（LocalDateTime 序列化字符串），只读。 */
  aiSummaryUpdatedAt: string | null
  visibility: KnowledgeBaseVisibility
  scopeCode: string | null
  embeddingModel: string | null
  chunkStrategy: KnowledgeChunkStrategy
  chunkSize: number
  chunkOverlap: number
  status: KnowledgeBaseStatus
  documentCount: number
  /** 是否计算图谱社区；仅所有者与运维管理员可改。 */
  communityEnabled: boolean
  /** 社区检索模式；仅所有者与运维管理员可改。 */
  communitySearchMode: KnowledgeCommunitySearchMode
  createTime: string
  updateTime: string
}

/** 知识库文档。 */
export interface KnowledgeDocument {
  id: number
  stableId: string
  knowledgeBaseId: number
  sourceDocumentId: number | null
  sourceDocumentVersionId: number | null
  uploadedBy: number | null
  sourceType: string
  sourceKey: string | null
  sourceUri: string | null
  activeRunId: string | null
  title: string
  /** 文档摘要：系统生成，只读。 */
  summary: string | null
  fileType: string | null
  fileSize: number | null
  contentHash: string | null
  status: KnowledgeDocumentStatus
  errorMessage: string | null
  chunkCount: number
  /** 3D 资产概要：仅 glb/gltf 解析成功后有值；旧数据、未解析或解析失败为 null。 */
  assetProfile: ModelAssetProfile | null
  createTime: string
  updateTime: string
}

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
}

/** 知识库统计。 */
export interface KnowledgeBaseStats {
  documentCount: number
  chunkCount: number
  embeddingCount: number
  totalSize: number
}

/** 知识文档当前发布代际的分块；内容只读，可启用/停用。 */
export interface KnowledgeChunk {
  id: string
  chunkIndex: number
  content: string
  tokenCount: number
  sectionPath: string | null
  pageNo: number | null
  enabled: boolean
}

/** 创建知识库入参。 */
export interface CreateKnowledgeBaseInput {
  name: string
  description?: string
  visibility?: KnowledgeBaseVisibility
  scopeCode?: string
  chunkStrategy?: KnowledgeChunkStrategy
  chunkSize?: number
  chunkOverlap?: number
}

/** 更新知识库入参：局部更新；社区字段仅所有者可提交，非所有者提交时整次保存被拒。 */
export interface UpdateKnowledgeBaseInput extends Partial<CreateKnowledgeBaseInput> {
  communityEnabled?: boolean
  communitySearchMode?: KnowledgeCommunitySearchMode
}

/** 图谱节点。 */
export interface GraphNode {
  id: string
  name: string
  type: string
  description: string | null
}

/** 图谱边。 */
export interface GraphEdge {
  id: string
  factKey: string
  sourceId: string
  targetId: string
  predicate: string
  confidence: number
  evidenceIds: string[]
}

/** 图谱数据。 */
export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/** 可过滤的知识来源类型。 */
export type KnowledgeSourceType = "FILE" | "URL" | "BUSINESS_OBJECT" | "SYSTEM"

/** 三路检索共享的来源过滤。 */
export interface KnowledgeSourceFilters {
  sourceTypes?: KnowledgeSourceType[]
  sourceKeys?: string[]
  documentIds?: string[]
}

/** 授权多库检索请求。 */
export interface SearchRequest {
  query: string
  knowledgeBaseIds?: string[]
  includePublic?: boolean
  knowledgeBaseWeights?: Record<string, number>
  sourceFilters?: KnowledgeSourceFilters
  topK: number
  threshold: number
  mode: KnowledgeSearchMode
}

/** 检索结果的可追溯来源。 */
export interface SearchResultSource {
  knowledgeBaseId: string
  knowledgeBaseName: string
  visibility: KnowledgeBaseVisibility
  documentId: string
  sourceType: KnowledgeSourceType
  sourceKey: string | null
  sourceUri: string | null
  runId: string
  focusChunkId: string
  factIds: string[]
  evidenceIds: string[]
}

/** 检索结果条目。 */
export interface SearchResultItem {
  candidateKey: string
  content: string
  score: number
  matchedChannels: KnowledgeSearchChannel[]
  source: SearchResultSource
}

/**
 * 知识库社区检索状态。
 * - NOT_APPLICABLE：当前检索模式不使用社区
 * - DISABLED：知识库未开启社区
 * - NOT_READY：尚无已发布社区或社区查询失败
 * - SKIPPED_SOURCE_FILTER：带来源过滤，跳过社区
 * - APPLIED：已应用社区
 */
export type KnowledgeCommunityStatus =
  | "NOT_APPLICABLE"
  | "DISABLED"
  | "NOT_READY"
  | "SKIPPED_SOURCE_FILTER"
  | "APPLIED"

/** 检索命中的社区摘要（LOCAL / DRIFT 附加的主题背景）。 */
export interface KnowledgeSearchCommunity {
  /** 所属知识库 stable_id */
  knowledgeBaseId: string
  /** 社区编号 */
  communityId: number
  /** 社区层级 */
  level: number
  /** 社区标题 */
  title: string
  /** 社区摘要 */
  summary: string
  /** 关键实体名称 */
  keyEntities: string[]
  /** 社区得分 */
  score: number
}

/** 授权多库检索响应。 */
export interface SearchResponse {
  results: SearchResultItem[]
  searchedKnowledgeBaseIds: string[]
  degradedChannels: KnowledgeSearchChannel[]
  /** 命中的社区摘要 */
  communities?: KnowledgeSearchCommunity[]
  /** 各知识库社区检索状态，key 为知识库 stable_id */
  communityStatuses?: Record<string, KnowledgeCommunityStatus>
}
