"use client"

/**
 * 3D 场景无可选资产空态（AAF-133 #S5，D26）：当前工作区没有已解析的 3D 模型时展示。
 *
 * 有资产管理新建权限时给出"去资产管理上传"入口；无权限时只提示联系管理员上传，不渲染入口。
 *
 * @example
 * <SceneAssetEmpty />
 *
 * @author AaronZZH & Kiro
 */

import { Box, Upload } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty"
import { useEntityAccess } from "@/lib/api/rest/user/permission"
import { paths } from "@/lib/constants/paths"

/** 资产管理实体 slug，与 EntityDef asset-model 一致。 */
const ASSET_MODEL_SLUG = "asset-model"

export function SceneAssetEmpty() {
  const { data: access } = useEntityAccess(ASSET_MODEL_SLUG)
  const canUpload = access?.create === true

  return (
    <Empty className="min-h-0 flex-1 rounded-xl border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Box />
        </EmptyMedia>
        <EmptyTitle>当前工作区还没有可用的 3D 模型</EmptyTitle>
        <EmptyDescription>
          {canUpload
            ? "在资产管理中上传 GLB 或 glTF 模型，解析完成后即可在这里查看和操作。"
            : "请联系管理员在资产管理中上传 3D 模型，解析完成后即可在这里查看和操作。"}
        </EmptyDescription>
      </EmptyHeader>
      {canUpload ? (
        <EmptyContent>
          <Button
            size="sm"
            nativeButton={false}
            render={<Link href={paths.workspace.module(ASSET_MODEL_SLUG)} />}
          >
            <Upload data-icon="inline-start" />
            去资产管理上传
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  )
}
