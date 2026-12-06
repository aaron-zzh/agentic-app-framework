/**
 * 知识库文档类别与处理状态展示（AAF-131 #13104）。
 *
 * 一期后端尚无 glTF 导入器：GLB/glTF 入库会以固定原因失败，前端对"3D 资产 + 该原因"显示"解析待上线"，
 * 不当作普通失败。
 *
 * @example
 * const status = documentStatusDisplay(doc)
 * <Badge className={status.className}><status.icon />{status.label}</Badge>
 *
 * @author AaronZZH & Kiro
 */

import { CheckCircle2, Clock, Hourglass, Loader2, type LucideIcon, XCircle } from "lucide-react"
import type { KnowledgeDocument, KnowledgeDocumentStatus } from "@/lib/types/knowledge"

/** 3D 模型文件类型，与后端 fileCategory=MODEL_3D 的口径一致。 */
export const MODEL_3D_FILE_TYPES: ReadonlySet<string> = new Set(["glb", "gltf"])

/** 后端对无导入器文件类型的固定失败原因。 */
export const UNSUPPORTED_PARSE_ERROR = "暂不支持解析该文件类型"

export interface DocumentStatusDisplay {
  label: string
  icon: LucideIcon
  spin?: boolean
  className: string
}

export const DOCUMENT_STATUS_MAP: Record<KnowledgeDocumentStatus, DocumentStatusDisplay> = {
  0: {
    label: "待处理",
    icon: Clock,
    className: "bg-muted text-muted-foreground"
  },
  1: {
    label: "处理中",
    icon: Loader2,
    spin: true,
    className: "bg-sky-500/10 text-sky-600 dark:text-sky-400"
  },
  2: {
    label: "已完成",
    icon: CheckCircle2,
    className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
  },
  3: {
    label: "失败",
    icon: XCircle,
    className: "bg-destructive/10 text-destructive"
  }
}

const PARSE_PENDING_STATUS: DocumentStatusDisplay = {
  label: "解析待上线",
  icon: Hourglass,
  className: "bg-amber-500/10 text-amber-600 dark:text-amber-400"
}

/** 是否为 3D 模型文档（按 fileType，大小写不敏感）。 */
export function isModel3dDocument(doc: Pick<KnowledgeDocument, "fileType">): boolean {
  return doc.fileType !== null && MODEL_3D_FILE_TYPES.has(doc.fileType.toLowerCase())
}

/** 是否为"解析待上线"：3D 模型、处理失败且失败原因为暂不支持解析。 */
export function isParsePending(
  doc: Pick<KnowledgeDocument, "fileType" | "status" | "errorMessage">
): boolean {
  return isModel3dDocument(doc) && doc.status === 3 && doc.errorMessage === UNSUPPORTED_PARSE_ERROR
}

/** 文档处理状态的展示配置。 */
export function documentStatusDisplay(
  doc: Pick<KnowledgeDocument, "fileType" | "status" | "errorMessage">
): DocumentStatusDisplay {
  return isParsePending(doc) ? PARSE_PENDING_STATUS : DOCUMENT_STATUS_MAP[doc.status]
}
