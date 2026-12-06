/**
 * 3D 资产预览对话框（AAF-131 #13105）：经原文件接口鉴权加载模型，交给共享 ModelViewer 渲染。
 *
 * 支持旋转缩放、播放模型自带动画、切换表情、点选部件查看部件名与材质。
 * 动画、表情、部件与材质列表全部取自已加载模型；交互状态只在本组件内，不进全局 store。
 * 依赖 three，引入方需以 `next/dynamic`（ssr: false）加载。
 *
 * @example
 * <AssetPreviewDialog knowledgeBaseId={id} document={doc} onOpenChange={(open) => !open && close()} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { type ModelAnimationState, ModelViewer } from "@/features/scene3d/viewer/ModelViewer"
import type { ModelInfo } from "@/features/scene3d/viewer/model-binding"
import { useModelBlobUrl } from "@/features/scene3d/viewer/use-model-blob-url"
import { useKnowledgeDocumentContent } from "@/lib/api/rest/knowledge/knowledge"
import type { KnowledgeDocument } from "@/lib/types/knowledge"

interface AssetPreviewDialogProps {
  knowledgeBaseId: string
  /** 预览的文档；null 时对话框关闭 */
  document: KnowledgeDocument | null
  onOpenChange: (open: boolean) => void
}

function ModelControls({
  info,
  animation,
  expression,
  selected,
  onPlay,
  onExpression,
  onSelect
}: {
  info: ModelInfo
  animation: ModelAnimationState | null
  expression: string | null
  selected: string | null
  onPlay: (key: string | null) => void
  onExpression: (key: string | null) => void
  onSelect: (key: string | null) => void
}) {
  const selectedPart = info.parts.find((part) => part.key === selected)

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <section className="flex flex-col gap-1.5">
        <h3 className="text-muted-foreground text-xs">动画</h3>
        {info.animations.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant={animation === null ? "secondary" : "outline"}
              size="xs"
              onClick={() => onPlay(null)}
            >
              停止
            </Button>
            {info.animations.map((name) => (
              <Button
                key={name}
                variant={animation?.key === name ? "secondary" : "outline"}
                size="xs"
                onClick={() => onPlay(name)}
              >
                {name}
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">模型不含动画</p>
        )}
      </section>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-muted-foreground text-xs">表情</h3>
        {info.expressions.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant={expression === null ? "secondary" : "outline"}
              size="xs"
              onClick={() => onExpression(null)}
            >
              默认
            </Button>
            {info.expressions.map((name) => (
              <Button
                key={name}
                variant={expression === name ? "secondary" : "outline"}
                size="xs"
                onClick={() => onExpression(name)}
              >
                {name}
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">模型不含表情</p>
        )}
      </section>
      <Separator />
      <section className="flex min-h-0 flex-1 flex-col gap-1.5">
        <h3 className="text-muted-foreground text-xs">部件（{info.parts.length}）</h3>
        <ScrollArea className="min-h-0 flex-1">
          <ul className="flex flex-col gap-0.5 pr-2">
            {info.parts.map((part) => (
              <li key={part.key}>
                <Button
                  variant={part.key === selected ? "secondary" : "ghost"}
                  size="xs"
                  className="w-full justify-start"
                  onClick={() => onSelect(part.key)}
                >
                  <span className="truncate">{part.name}</span>
                </Button>
              </li>
            ))}
          </ul>
        </ScrollArea>
      </section>
      <Separator />
      {selectedPart ? (
        <section className="flex flex-col gap-1.5" aria-label="选中部件">
          <p className="font-medium text-sm">{selectedPart.name}</p>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            <span className="text-muted-foreground">材质</span>
            {selectedPart.materials.length > 0
              ? selectedPart.materials.map((name) => (
                  <Badge key={name} variant="secondary">
                    {name}
                  </Badge>
                ))
              : "无"}
          </div>
        </section>
      ) : (
        <Empty className="p-2">
          <EmptyHeader>
            <EmptyTitle>未选中部件</EmptyTitle>
            <EmptyDescription>点击模型或部件列表查看部件材质</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  )
}

function AssetPreviewBody({
  knowledgeBaseId,
  document
}: {
  knowledgeBaseId: string
  document: KnowledgeDocument
}) {
  const { data: blob, isError } = useKnowledgeDocumentContent(knowledgeBaseId, document.id)
  const url = useModelBlobUrl(blob)
  const [info, setInfo] = useState<ModelInfo | null>(null)
  const [animation, setAnimation] = useState<ModelAnimationState | null>(null)
  const [expression, setExpression] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>模型加载失败</AlertTitle>
        <AlertDescription>无法读取原文件，请确认有该知识库的读权限后重试</AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="grid h-[70vh] min-h-0 gap-4 md:grid-cols-[1fr_16rem]">
      <div className="min-h-0 overflow-hidden rounded-xl border bg-muted/30">
        {url ? (
          <ModelViewer
            url={url}
            animation={animation}
            expression={expression}
            selected={selected}
            onSelect={setSelected}
            onLoad={setInfo}
          />
        ) : (
          <Skeleton className="size-full rounded-none" />
        )}
      </div>
      {info ? (
        <ModelControls
          info={info}
          animation={animation}
          expression={expression}
          selected={selected}
          onPlay={(key) =>
            setAnimation((prev) => (key ? { key, seq: (prev?.seq ?? 0) + 1 } : null))
          }
          onExpression={setExpression}
          onSelect={setSelected}
        />
      ) : (
        <Skeleton className="h-full" />
      )}
    </div>
  )
}

export function AssetPreviewDialog({
  knowledgeBaseId,
  document,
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
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
