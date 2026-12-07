/**
 * 3D 模型资产写操作附加处理（AAF-133 #13312）：通用表单保存、新建与 reparse/resync 动作成功后执行。
 *
 * - 失效 CRUD 以外的关联查询（模型文件、知识库文档列表与资产概要）；CRUD 查询由实体引擎按资源失效，
 *   子模型列表同属该资源，改挂或删除后随之刷新
 * - 以警告提示展示响应中的 `warnings`（跳过的知识库、父模型内容过期等，文案由服务端给出）与解析失败结果
 *
 * @example
 * registerMutationEffect("asset-model", assetModelMutationEffect)
 *
 * @author AaronZZH & Kiro
 */

import { toast } from "sonner"
import type { EntityMutationEffect } from "@/features/entity-engine/lib/component-registry"
import { invalidateAssetRelatedQueries } from "@/lib/api/rest/asset"

interface AssetWriteResult {
  parseStatus: string | null
  parseMessage: string | null
  warnings: string[]
}

/** 从写操作响应中读取提示相关字段；结构不符时返回 null。 */
function readAssetWriteResult(result: unknown): AssetWriteResult | null {
  if (typeof result !== "object" || result === null) return null
  const record = result as Record<string, unknown>
  const warnings = Array.isArray(record.warnings)
    ? record.warnings.filter((item): item is string => typeof item === "string")
    : []
  return {
    parseStatus: typeof record.parseStatus === "string" ? record.parseStatus : null,
    parseMessage: typeof record.parseMessage === "string" ? record.parseMessage : null,
    warnings
  }
}

export const assetModelMutationEffect: EntityMutationEffect = async ({
  queryClient,
  operation,
  actionKey,
  result
}) => {
  const asset = readAssetWriteResult(result)
  if (asset?.parseStatus === "FAILED") {
    const reason = asset.parseMessage ?? "未知原因"
    if (operation === "create") {
      toast.warning(`3D 模型已创建，但解析失败：${reason}`)
    } else if (operation === "action" && actionKey === "reparse") {
      toast.warning(`重新解析失败：${reason}，已保留原解析结果`)
    }
  }
  for (const warning of asset?.warnings ?? []) {
    toast.warning(warning)
  }
  await invalidateAssetRelatedQueries(queryClient)
}
