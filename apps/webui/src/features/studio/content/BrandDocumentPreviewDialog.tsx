/**
 * 品牌资料文档预览：按品牌版本冻结的精确文档版本只读展示正文。
 * @author AaronZZH & Kiro
 */

"use client"

import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useDocumentVersion } from "@/lib/api/rest/system/document"

export interface BrandDocumentPreviewTarget {
  documentId: number
  documentVersionId: number
  title: string
}

interface BrandDocumentPreviewDialogProps {
  /** 为空时关闭 */
  target: BrandDocumentPreviewTarget | null
  onOpenChange: (open: boolean) => void
}

/** 只读预览品牌版本引用的文档版本；修改需到文档中心编辑后再发布新的品牌版本。 */
export function BrandDocumentPreviewDialog({
  target,
  onOpenChange
}: BrandDocumentPreviewDialogProps) {
  const {
    data: version,
    isLoading,
    error
  } = useDocumentVersion(target?.documentId ?? null, target?.documentVersionId ?? null)

  return (
    <Dialog open={target !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{target?.title ?? "资料文档"}</DialogTitle>
          <DialogDescription>
            品牌版本引用的固定版本（v{version?.versionNo ?? "-"}），AI 生成时读取的就是这份内容。
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <Skeleton className="h-64 w-full" />
        ) : error ? (
          <p className="text-destructive text-sm">
            {error instanceof Error ? error.message : "文档读取失败"}
          </p>
        ) : (
          <article className="prose prose-sm dark:prose-invert max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {version?.content || "暂无内容"}
            </ReactMarkdown>
          </article>
        )}
      </DialogContent>
    </Dialog>
  )
}
