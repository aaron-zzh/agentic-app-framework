/**
 * 3D 资产卡片（AAF-131 #13104、#13109）：展示名称、格式与处理状态，点击名称区域打开预览。
 * 有资产概要时显示部件、材质、动画数；概要为 null（旧数据、未解析或解析失败）时不显示。
 *
 * @example
 * <Asset3dCard document={doc} onOpen={() => setPreview(doc)} action={<DeleteButton />} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Box } from "lucide-react"
import type { ReactNode } from "react"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card"
import type { KnowledgeDocument } from "@/lib/types/knowledge"
import { cn } from "@/lib/utils/index"
import { documentStatusDisplay } from "../document-status"

interface Asset3dCardProps {
  document: KnowledgeDocument
  onOpen: () => void
  /** 右上角操作区（如删除） */
  action?: ReactNode
}

export function Asset3dCard({ document, onOpen, action }: Asset3dCardProps) {
  const status = documentStatusDisplay(document)
  const profile = document.assetProfile

  return (
    <Card size="sm" className="transition-colors hover:bg-muted/40">
      <CardHeader>
        <CardTitle>
          <button
            type="button"
            className="flex min-w-0 items-center gap-2 text-left"
            aria-label={`预览 ${document.title}`}
            onClick={onOpen}
          >
            <Box className="shrink-0 text-muted-foreground" />
            <span className="truncate">{document.title}</span>
          </button>
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-1.5">
          {document.fileType ? (
            <Badge variant="outline">{document.fileType.toUpperCase()}</Badge>
          ) : null}
          <Badge variant="ghost" className={cn("hover:bg-inherit", status.className)}>
            <status.icon className={status.spin ? "animate-spin" : undefined} />
            {status.label}
          </Badge>
        </CardDescription>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      {profile ? (
        <CardContent>
          <p className="text-muted-foreground text-xs">
            部件 {profile.parts} · 材质 {profile.materials} · 动画 {profile.animations}
          </p>
        </CardContent>
      ) : null}
    </Card>
  )
}
