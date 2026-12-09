/**
 * 3D 模型资产记录级自定义视图（AAF-133 #13312，EntityDef.customViews component = asset-model-preview）。
 *
 * 三栏：左栏子模型列表与知识库同步状态，中间画布、右侧控制面板（共享 AssetModelPreview）。
 * - 子模型列表走 CRUD 查询窗口 `parentId eq {当前资产}`，只列直接子模型；无子模型时不显示卡片
 * - 点击解析成功的子模型切换画布，当前子模型只存在组件状态，不写 URL；解析失败的子模型只给"详情"链接
 * - 同步状态取详情 `knowledgeBindings`，绑定待处理或处理中时详情每 5 秒刷新
 * 写操作（重新解析、重新同步、保存）走 EntityDef actions 与通用表单，本视图只做展示与交互。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft } from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useMemo, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import type { CustomViewProps, EntityDef } from "@/features/entity-engine/types"
import { DOCUMENT_STATUS_MAP } from "@/features/knowledge/document-status"
import { useAssetModelDetail, useAssetModelFile } from "@/lib/api/rest/asset"
import {
  encodeFilterParams,
  entityQueryWindowPrefix,
  useEntityQueryWindow
} from "@/lib/api/rest/entity"
import { paths } from "@/lib/constants/paths"
import type {
  AssetKnowledgeBinding,
  AssetModel,
  AssetParseStatus,
  ModelAssetProfile
} from "@/lib/types/asset"
import { cn } from "@/lib/utils/cn"
import { formatTimeAgo } from "@/lib/utils/time"

// three 只能在浏览器加载
const AssetModelPreview = dynamic(
  () => import("./AssetModelPreview").then((loaded) => loaded.AssetModelPreview),
  { ssr: false, loading: () => <Skeleton className="h-[70vh] w-full" /> }
)

/** 子模型列表上限，超出时给"查看全部"跳到按父模型筛选的列表。 */
const CHILD_LIMIT = 50

const PARSE_STATUS: Record<AssetParseStatus, { label: string; className: string }> = {
  PARSED: { label: "已解析", className: DOCUMENT_STATUS_MAP[2].className },
  FAILED: { label: "解析失败", className: DOCUMENT_STATUS_MAP[3].className }
}

const STALE_CLASS = "bg-amber-500/10 text-amber-600 dark:text-amber-400"
const INVALID_CLASS = DOCUMENT_STATUS_MAP[3].className

/** 子模型列表项：取自 CRUD 列表记录。 */
interface ChildModel {
  id: string
  name: string
  format: string | null
  mountNode: string | null
  mountNodeValid: boolean | null
  parseStatus: AssetParseStatus
  profile: ModelAssetProfile | null
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null
}

function readProfile(value: unknown): ModelAssetProfile | null {
  if (typeof value !== "object" || value === null) return null
  // 概要结构由后端 ModelAssetProfile 定义，这里只确认驱动关系字段存在
  return "animationDrivenParts" in value ? (value as ModelAssetProfile) : null
}

function toChildModel(record: Record<string, unknown>): ChildModel {
  return {
    id: String(record.id),
    name: readString(record.name) ?? String(record.id),
    format: readString(record.format),
    mountNode: readString(record.mountNode),
    mountNodeValid: typeof record.mountNodeValid === "boolean" ? record.mountNodeValid : null,
    parseStatus: record.parseStatus === "PARSED" ? "PARSED" : "FAILED",
    profile: readProfile(record.profile)
  }
}

function childFilterParams(parentId: string): Record<string, string> {
  return encodeFilterParams([{ field: "parentId", operator: "eq", values: [parentId] }])
}

function previewHref(entity: EntityDef, id: string | number): string {
  return `${paths.workspace.record(entity.slug, String(id))}?view=preview`
}

function ParseStatusBadge({ status }: { status: AssetParseStatus }) {
  const display = PARSE_STATUS[status]
  return (
    <Badge variant="outline" className={cn("border-transparent", display.className)}>
      {display.label}
    </Badge>
  )
}

function InvalidMountBadge({ label = "挂载节点已失效" }: { label?: string }) {
  return (
    <Badge variant="outline" className={cn("border-transparent", INVALID_CLASS)}>
      {label}
    </Badge>
  )
}

/** 预览条：返回父模型、面包屑、格式与解析状态、本资产的父模型与挂载节点。 */
function PreviewBar({
  entity,
  asset,
  child,
  onBack
}: {
  entity: EntityDef
  asset: AssetModel
  child: ChildModel | null
  onBack: () => void
}) {
  const format = child ? child.format : asset.format
  const parseStatus = child ? child.parseStatus : asset.parseStatus
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {child ? (
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft data-icon="inline-start" />
          返回 {asset.name}
        </Button>
      ) : null}
      <p className="font-medium">
        {asset.name}
        {child ? <span className="text-muted-foreground"> › {child.name}</span> : null}
      </p>
      {format ? <Badge variant="secondary">{format.toUpperCase()}</Badge> : null}
      <ParseStatusBadge status={parseStatus} />
      {asset.parentId != null ? (
        <div className="ml-auto flex flex-wrap items-center gap-1.5 text-muted-foreground text-xs">
          <span>父模型：</span>
          <Link
            href={previewHref(entity, asset.parentId)}
            className="text-primary underline-offset-4 hover:underline"
          >
            {asset.parent?.label ?? asset.parentName ?? String(asset.parentId)}
          </Link>
          {asset.mountNode ? <span>挂载于 {asset.mountNode}</span> : null}
          {asset.mountNodeValid === false ? <InvalidMountBadge /> : null}
        </div>
      ) : null}
    </div>
  )
}

/** 子模型卡片：无子模型时不渲染。 */
function ChildModelsCard({
  entity,
  parentId,
  selectedId,
  onSelect
}: {
  entity: EntityDef
  parentId: string
  selectedId: string | null
  onSelect: (child: ChildModel) => void
}) {
  const queryClient = useQueryClient()
  const { data, isLoading, error, pagination } = useEntityQueryWindow(entity, {
    page: 1,
    pageSize: CHILD_LIMIT,
    ...childFilterParams(parentId)
  })
  const children = useMemo(
    () =>
      data
        .map(toChildModel)
        .sort((left, right) => left.name.localeCompare(right.name, "zh-Hans-CN")),
    [data]
  )

  if (isLoading) {
    return (
      <Card size="sm">
        <CardHeader>
          <CardTitle>子模型</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </CardContent>
      </Card>
    )
  }

  if (error) {
    return (
      <Card size="sm">
        <CardHeader>
          <CardTitle>子模型</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center gap-2 text-muted-foreground text-xs">
          子模型列表加载失败
          <Button
            variant="outline"
            size="xs"
            onClick={() =>
              void queryClient.invalidateQueries({ queryKey: entityQueryWindowPrefix(entity) })
            }
          >
            重试
          </Button>
        </CardContent>
      </Card>
    )
  }

  if (children.length === 0) return null

  const listHref = `${paths.workspace.module(entity.slug)}?${new URLSearchParams(
    childFilterParams(parentId)
  ).toString()}`

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>子模型（{pagination.total}）</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-1">
          {children.map((child) => {
            const current = child.id === selectedId
            const mount = (
              <span className="flex flex-wrap items-center gap-1 text-muted-foreground text-xs">
                {child.mountNode ?? "未指定挂载节点"}
                {child.mountNodeValid === false ? <InvalidMountBadge label="已失效" /> : null}
              </span>
            )
            return (
              <li key={child.id}>
                {child.parseStatus === "PARSED" ? (
                  <Button
                    variant={current ? "secondary" : "ghost"}
                    aria-current={current ? "true" : undefined}
                    className="h-auto min-h-10 w-full justify-between py-1.5 text-left"
                    onClick={() => onSelect(child)}
                  >
                    <span className="flex min-w-0 flex-col items-start gap-0.5">
                      <span className="truncate font-medium">{child.name}</span>
                      {mount}
                    </span>
                    <ParseStatusBadge status={child.parseStatus} />
                  </Button>
                ) : (
                  <div className="flex min-h-10 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm">
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate font-medium text-muted-foreground">
                        {child.name}
                      </span>
                      <span className="text-muted-foreground text-xs">解析失败，无法预览</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <ParseStatusBadge status={child.parseStatus} />
                      <Button
                        variant="link"
                        size="xs"
                        nativeButton={false}
                        render={<Link href={paths.workspace.record(entity.slug, child.id)} />}
                      >
                        详情
                      </Button>
                    </span>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {pagination.total > children.length ? (
          <Button
            variant="link"
            size="xs"
            className="mt-1 px-0"
            nativeButton={false}
            render={<Link href={listHref} />}
          >
            查看全部 {pagination.total} 个子模型
          </Button>
        ) : null}
      </CardContent>
    </Card>
  )
}

function BindingItem({ binding }: { binding: AssetKnowledgeBinding }) {
  const status = binding.status != null ? DOCUMENT_STATUS_MAP[binding.status] : null
  return (
    <li className="flex flex-col gap-1 rounded-md border p-2 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        {binding.knowledgeBaseName ? (
          <Link
            href={`/studio/knowledge/${binding.knowledgeBaseId}`}
            className="truncate font-medium text-primary underline-offset-4 hover:underline"
          >
            {binding.knowledgeBaseName}
          </Link>
        ) : (
          <span className="text-muted-foreground">无权查看的知识库</span>
        )}
        {status ? (
          <Badge variant="outline" className={cn("border-transparent", status.className)}>
            <status.icon data-icon="inline-start" className={cn(status.spin && "animate-spin")} />
            {status.label}
          </Badge>
        ) : null}
        {binding.stale ? (
          <Badge variant="outline" className={cn("border-transparent", STALE_CLASS)}>
            内容过期
          </Badge>
        ) : null}
      </div>
      {binding.stale ? (
        <p className="text-muted-foreground text-xs">
          你对该知识库没有写权限，内容未更新；需由有写权限的用户重新同步
        </p>
      ) : null}
      {binding.status === 3 && binding.errorMessage ? (
        <p className="line-clamp-2 break-all text-destructive text-xs">{binding.errorMessage}</p>
      ) : null}
      {binding.updateTime ? (
        <p className="self-end text-muted-foreground text-xs">
          {formatTimeAgo(binding.updateTime)}
        </p>
      ) : null}
    </li>
  )
}

/** 知识库同步卡片：始终描述本资产，不随子模型切换变化。 */
function KnowledgeSyncCard({ asset }: { asset: AssetModel }) {
  const bindings = asset.knowledgeBindings ?? []
  const needsResync = bindings.some((binding) => binding.stale || binding.status === 3)

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>知识库同步</CardTitle>
        {needsResync ? <CardDescription>可在页头执行「重新同步」</CardDescription> : null}
      </CardHeader>
      <CardContent>
        {asset.parseStatus === "FAILED" ? (
          <Empty className="p-2">
            <EmptyHeader>
              <EmptyDescription>解析失败的资产不会同步到知识库</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : bindings.length === 0 ? (
          <Empty className="p-2">
            <EmptyHeader>
              <EmptyTitle>未同步到知识库</EmptyTitle>
              <EmptyDescription>在详情中选择要同步的知识库</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex flex-col gap-2">
            {bindings.map((binding) => (
              <BindingItem key={binding.knowledgeBaseId} binding={binding} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** 画布区：当前模型（本资产或所选子模型）的共享预览。 */
function ModelCanvas({
  entity,
  modelId,
  parseStatus,
  parseMessage,
  fallbackProfile
}: {
  entity: EntityDef
  modelId: string
  parseStatus: AssetParseStatus
  parseMessage: string | null
  fallbackProfile: ModelAssetProfile | null
}) {
  const parsed = parseStatus === "PARSED"
  const file = useAssetModelFile(modelId, parsed)
  // 子模型列表记录可能不带完整概要，以详情为准；中文显示名只取详情
  const { data: detail } = useAssetModelDetail(entity, parsed ? modelId : undefined)
  const profile = detail?.profile ?? fallbackProfile

  if (!parsed) {
    return (
      <Empty className="h-[70vh] rounded-xl border">
        <EmptyHeader>
          <EmptyTitle>解析失败，无法预览</EmptyTitle>
          <EmptyDescription>
            {parseMessage ? `${parseMessage}。` : null}可替换文件或执行「重新解析」
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <AssetModelPreview
      key={modelId}
      file={file}
      drivenParts={profile?.animationDrivenParts ?? null}
      displayNames={detail?.displayNames ?? null}
      errorDescription="无法读取模型文件，请稍后重试"
    />
  )
}

export function AssetModelPreviewView({ entity, recordId }: CustomViewProps) {
  const { data: asset, isLoading, isError, refetch } = useAssetModelDetail(entity, recordId)
  // 当前预览的子模型只存在组件状态，离开视图即回到本资产
  const [child, setChild] = useState<ChildModel | null>(null)

  if (isLoading) {
    return (
      <div className="grid gap-4 p-4 lg:grid-cols-[14rem_1fr]">
        <Skeleton className="h-64" />
        <Skeleton className="h-[70vh]" />
      </div>
    )
  }

  if (isError || !asset || !recordId) {
    return (
      <Alert variant="destructive" className="m-4">
        <AlertTitle>资产加载失败</AlertTitle>
        <AlertDescription>
          无法读取资产详情，请稍后重试
          <Button variant="outline" size="xs" className="mt-2" onClick={() => void refetch()}>
            重试
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  const current = child
    ? {
        id: child.id,
        parseStatus: child.parseStatus,
        parseMessage: null,
        profile: child.profile
      }
    : {
        id: String(asset.id),
        parseStatus: asset.parseStatus,
        parseMessage: asset.parseMessage,
        profile: asset.profile
      }

  return (
    <div className="flex min-h-0 flex-col gap-3 p-4">
      <PreviewBar entity={entity} asset={asset} child={child} onBack={() => setChild(null)} />
      <div className="grid min-h-0 gap-4 lg:grid-cols-[14rem_1fr]">
        <aside className="order-2 flex min-w-0 flex-col gap-3 lg:order-1">
          <ChildModelsCard
            entity={entity}
            parentId={recordId}
            selectedId={child?.id ?? null}
            onSelect={setChild}
          />
          <KnowledgeSyncCard asset={asset} />
        </aside>
        <div className="order-1 min-w-0 lg:order-2">
          <ModelCanvas
            entity={entity}
            modelId={current.id}
            parseStatus={current.parseStatus}
            parseMessage={current.parseMessage}
            fallbackProfile={current.profile}
          />
        </div>
      </div>
    </div>
  )
}
