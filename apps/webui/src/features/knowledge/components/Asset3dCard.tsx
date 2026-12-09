/**
 * 3D 资产卡片（AAF-131 #13104、#13109，AAF-133 #13313）：展示名称、格式与处理状态（即该知识库绑定的同步状态），
 * 点击名称区域打开预览。派生文档显示"由{managedBy}维护"只读徽标，卡片不放写操作。
 *
 * 部件、材质、动画、骨骼数取自知识库侧资产概要批量接口，由调用方传入：
 * 加载中显示窄骨架；加载失败、概要为 null 或文档不在结果中时不显示计数。
 *
 * @example
 * <Asset3dCard document={doc} profile={profiles.get(doc.id) ?? null} profileLoading={isLoading} onOpen={() => open(doc.id)} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Box } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { ModelAssetProfile } from "@/lib/types/asset"
import type { KnowledgeDocument } from "@/lib/types/knowledge"
import { cn } from "@/lib/utils/index"
import { documentStatusDisplay } from "../document-status"

interface Asset3dCardProps {
  document: KnowledgeDocument
  /** 资产概要；无概要或不可用时为 null */
  profile: ModelAssetProfile | null
  /** 概要批量请求加载中 */
  profileLoading?: boolean
  onOpen: () => void
}

export function Asset3dCard({
  document,
  profile,
  profileLoading = false,
  onOpen
}: Asset3dCardProps) {
  const status = documentStatusDisplay(document)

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
          {document.managedBy ? (
            <Tooltip>
              <TooltipTrigger
                render={<Badge variant="outline" className="text-muted-foreground" />}
              >
                由{document.managedBy}维护
              </TooltipTrigger>
              <TooltipContent>
                该文档由{document.managedBy}同步，需在{document.managedBy}中修改
              </TooltipContent>
            </Tooltip>
          ) : null}
        </CardDescription>
      </CardHeader>
      {profileLoading ? (
        <CardContent>
          <Skeleton className="h-4 w-40" />
        </CardContent>
      ) : profile ? (
        <CardContent>
          <p className="text-muted-foreground text-xs">
            部件 {profile.parts} · 材质 {profile.materials} · 动画 {profile.animations} · 骨骼{" "}
            {profile.bones}
          </p>
        </CardContent>
      ) : null}
    </Card>
  )
}
