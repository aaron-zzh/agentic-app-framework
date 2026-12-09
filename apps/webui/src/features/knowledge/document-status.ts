/**
 * 知识库文档类别与处理状态展示（AAF-131 #13104）。
 *
 * @example
 * const status = documentStatusDisplay(doc)
 * <Badge className={status.className}><status.icon />{status.label}</Badge>
 *
 * @author AaronZZH & Kiro
 */

import { CheckCircle2, Clock, Loader2, type LucideIcon, XCircle } from "lucide-react"
import type { KnowledgeDocument, KnowledgeDocumentStatus } from "@/lib/types/knowledge"

/** 3D 模型文件类型，与后端 fileCategory=MODEL_3D 的口径一致。 */
export const MODEL_3D_FILE_TYPES: ReadonlySet<string> = new Set(["glb", "gltf"])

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

/** 是否为 3D 模型文档（按 fileType，大小写不敏感）。 */
export function isModel3dDocument(doc: Pick<KnowledgeDocument, "fileType">): boolean {
  return doc.fileType !== null && MODEL_3D_FILE_TYPES.has(doc.fileType.toLowerCase())
}

/** 文档处理状态的展示配置。 */
export function documentStatusDisplay(
  doc: Pick<KnowledgeDocument, "status">
): DocumentStatusDisplay {
  return DOCUMENT_STATUS_MAP[doc.status]
}
