/**
 * 知识库侧 3D 资产预览对话框（AAF-131 #13105，AAF-133 #13313 迁入 features/asset）。
 *
 * 模型文件经知识库侧资产接口按知识库读权限加载，预览主体为共享 AssetModelPreview；
 * 驱动关系取自调用方传入的资产概要（知识库卡片批量概要），概要为 null 时不显示。
 * 403 提示需要读权限，404 提示资产已删除或文档已更新，均不给重试；其他错误可重试。
 * 依赖 three，引入方需以 `next/dynamic`（ssr: false）加载。
 *
 * @example
 * <AssetPreviewDialog
 *   knowledgeBaseId={id}
 *   document={doc}
 *   drivenParts={profile?.animationDrivenParts ?? null}
 *   onOpenChange={(open) => !open && close()}
 * />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { ApiError } from "@/lib/api/errors"
import { useAssetKnowledgeModelFile } from "@/lib/api/rest/asset"
import type { AssetDisplayNames } from "@/lib/types/asset"
import { AssetModelPreview } from "./AssetModelPreview"

/** 预览目标：只用文档列表当前返回的派生文档 id 与标题。 */
export interface AssetPreviewTarget {
  id: number
  title: string
}

interface AssetPreviewDialogProps {
  knowledgeBaseId: string
  /** 为 null 时对话框关闭 */
  document: AssetPreviewTarget | null
  /** 资产概要中的动画 → 受驱动部件名；无概要时为 null */
  drivenParts: Record<string, string[]> | null
  /** 动画与表情中文名；无概要时为 null，显示原名 */
  displayNames: AssetDisplayNames | null
  onOpenChange: (open: boolean) => void
}

/** 按 HTTP 状态给出加载失败说明；403、404 不可重试。 */
function describeFileError(error: unknown): { description: string; retryable: boolean } {
  if (error instanceof ApiError && error.code === 403) {
    return { description: "无权预览：需要该知识库的读权限", retryable: false }
  }
  if (error instanceof ApiError && error.code === 404) {
    return { description: "该资产已删除或文档已更新，请刷新列表", retryable: false }
  }
  return { description: "模型加载失败，请稍后重试", retryable: true }
}

function AssetPreviewBody({
  knowledgeBaseId,
  document,
  drivenParts,
  displayNames
}: {
  knowledgeBaseId: string
  document: AssetPreviewTarget
  drivenParts: Record<string, string[]> | null
  displayNames: AssetDisplayNames | null
}) {
  const file = useAssetKnowledgeModelFile(knowledgeBaseId, document.id)
  const { description, retryable } = describeFileError(file.error)
  return (
    <AssetModelPreview
      file={{
        data: file.data,
        isError: file.isError,
        refetch: retryable ? file.refetch : undefined
      }}
      drivenParts={drivenParts}
      displayNames={displayNames}
      errorDescription={description}
    />
  )
}

export function AssetPreviewDialog({
  knowledgeBaseId,
  document,
  drivenParts,
  displayNames,
  onOpenChange
}: AssetPreviewDialogProps) {
  return (
    <Dialog open={document !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{document?.title ?? "3D 资产预览"}</DialogTitle>
          <DialogDescription>拖动旋转、滚轮缩放；点击模型或部件列表查看部件材质</DialogDescription>
        </DialogHeader>
        {document ? (
          <AssetPreviewBody
            key={document.id}
            knowledgeBaseId={knowledgeBaseId}
            document={document}
            drivenParts={drivenParts}
            displayNames={displayNames}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
