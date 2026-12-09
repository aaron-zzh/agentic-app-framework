/**
 * 共享 3D 资产预览主体（AAF-133 #13312，由 AAF-131 AssetPreviewDialog 拆出）：画布 + 控制面板。
 *
 * 支持旋转缩放、播放模型自带动画、切换表情、点选部件查看部件名与材质。
 * 动画、表情、部件与材质列表全部取自已加载模型；驱动关系取自资产概要 `animationDrivenParts`，
 * 前端不重复推导，概要为 null 时不显示。动画、表情按资产 `sceneConfig` 中的 name 显示中文名，未配置时显示原名，
 * 按钮 title 为原名，播放与表情控制仍用原名；动画循环与末帧停留读 `sceneConfig.animations`。
 * 交互状态只在本组件内，不进全局 store。
 *
 * 数据源由调用方注入：资产后台传 `useAssetModelFile` 的结果，知识库侧传知识库侧文件查询的结果。
 * 切换模型时以 `key` 重挂载以重置交互状态。依赖 three，引入方需以 `next/dynamic`（ssr: false）加载。
 *
 * @example
 * const file = useAssetModelFile(asset.id)
 * <AssetModelPreview
 *   key={asset.id}
 *   file={file}
 *   drivenParts={asset.profile?.animationDrivenParts ?? null}
 *   sceneConfig={asset.sceneConfig}
 * />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo, useState } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { type ModelAnimationState, ModelViewer } from "@/features/scene3d/viewer/ModelViewer"
import type { ModelInfo } from "@/features/scene3d/viewer/model-binding"
import { useModelBlobUrl } from "@/features/scene3d/viewer/use-model-blob-url"
import type { AssetSceneConfig } from "@/lib/types/asset"
import { cn } from "@/lib/utils/cn"

/** 模型文件来源：调用方以 TanStack Query 获取的查询结果。 */
export interface AssetModelFileSource {
  data: Blob | undefined
  isError: boolean
  /** 提供时加载失败提示显示"重试" */
  refetch?: () => unknown
}

export interface AssetModelPreviewProps {
  file: AssetModelFileSource
  /** 资产概要中的动画 → 受驱动部件名；概要为 null 时不显示驱动关系 */
  drivenParts: Record<string, string[]> | null
  /** 3D 场景配置，取动画与表情中文名；为 null 时全部显示原名 */
  sceneConfig: AssetSceneConfig | null
  /** 加载失败时的说明文案 */
  errorDescription?: string
  className?: string
}

/** 按场景配置取中文名，未配置时回退原名。 */
function displayName(
  group: Record<string, { name?: string }> | undefined,
  name: string
): string {
  return group?.[name]?.name ?? name
}

/**
 * 播放行为取自资产 `sceneConfig.animations`（后端按词表生成默认值，管理员可改）：loop 为真循环播放；
 * 非循环动画中 holdOnFinish 为真的（倒地、坐下）停在最后一帧，其余播完即停止。未配置的动画按不循环、不停在末帧。
 * 与 3D 场景页读取同一份配置，前端不另做推断。
 */
function animationLoopsOf(
  animations: readonly string[],
  sceneConfig: AssetSceneConfig | null
): Record<string, boolean> {
  return Object.fromEntries(
    animations.map((name) => [name, sceneConfig?.animations?.[name]?.loop === true])
  )
}

function holdsOnFinish(sceneConfig: AssetSceneConfig | null, name: string): boolean {
  return sceneConfig?.animations?.[name]?.holdOnFinish === true
}

function ModelControls({
  info,
  drivenParts,
  sceneConfig,
  animation,
  expression,
  selected,
  onPlay,
  onExpression,
  onSelect
}: {
  info: ModelInfo
  drivenParts: Record<string, string[]> | null
  sceneConfig: AssetSceneConfig | null
  animation: ModelAnimationState | null
  expression: string | null
  selected: string | null
  onPlay: (key: string | null) => void
  onExpression: (key: string | null) => void
  onSelect: (key: string | null) => void
}) {
  const selectedPart = info.parts.find((part) => part.key === selected)
  const isPart = (part: ModelInfo["parts"][number], name: string) =>
    name === part.key || name === part.name
  // 当前动画驱动的部件名；未播放动画或无概要时为 null
  const animationParts = animation && drivenParts ? (drivenParts[animation.key] ?? []) : null
  // 驱动选中部件的动画；未选中部件或无概要时为 null
  const partAnimations =
    selectedPart && drivenParts
      ? Object.entries(drivenParts)
          .filter(([, names]) => names.some((name) => isPart(selectedPart, name)))
          .map(([name]) => name)
      : null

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
                title={name}
                onClick={() => onPlay(name)}
              >
                {displayName(sceneConfig?.animations, name)}
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">模型不含动画</p>
        )}
        {animationParts ? (
          <p className="text-muted-foreground text-xs">
            {animationParts.length > 0
              ? `驱动部件：${animationParts.join("、")}`
              : "该动画不驱动任何部件"}
          </p>
        ) : null}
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
                title={name}
                onClick={() => onExpression(name)}
              >
                {displayName(sceneConfig?.expressions, name)}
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
                  {animationParts?.some((name) => isPart(part, name)) ? (
                    <Badge variant="outline" className="ml-auto">
                      驱动
                    </Badge>
                  ) : null}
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
          {partAnimations ? (
            <div className="flex flex-wrap items-center gap-1 text-xs">
              <span className="text-muted-foreground">驱动动画</span>
              {partAnimations.length > 0
                ? partAnimations.map((name) => (
                    <Badge key={name} variant="outline" title={name}>
                      {displayName(sceneConfig?.animations, name)}
                    </Badge>
                  ))
                : "无"}
            </div>
          ) : null}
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

export function AssetModelPreview({
  file,
  drivenParts,
  sceneConfig,
  errorDescription = "无法读取模型文件，请稍后重试",
  className
}: AssetModelPreviewProps) {
  const url = useModelBlobUrl(file.data)
  const [info, setInfo] = useState<ModelInfo | null>(null)
  const [animation, setAnimation] = useState<ModelAnimationState | null>(null)
  const [expression, setExpression] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const animationLoops = useMemo(
    () => animationLoopsOf(info?.animations ?? [], sceneConfig),
    [info, sceneConfig]
  )
  // 非循环动画播完：holdOnFinish 的停在最后一帧，其余停止播放（回到"停止"状态）
  const handleAnimationFinished = (key: string) => {
    if (holdsOnFinish(sceneConfig, key)) return
    setAnimation((prev) => (prev?.key === key ? null : prev))
  }

  if (file.isError) {
    const { refetch } = file
    return (
      <Alert variant="destructive">
        <AlertTitle>模型加载失败</AlertTitle>
        <AlertDescription>
          {errorDescription}
          {refetch ? (
            <Button variant="outline" size="xs" className="mt-2" onClick={() => void refetch()}>
              重试
            </Button>
          ) : null}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className={cn("grid h-[70vh] min-h-0 gap-4 md:grid-cols-[1fr_16rem]", className)}>
      <div className="min-h-0 overflow-hidden rounded-xl border bg-muted/30">
        {url ? (
          <ModelViewer
            url={url}
            animation={animation}
            animationLoops={animationLoops}
            expression={expression}
            selected={selected}
            onSelect={setSelected}
            onLoad={setInfo}
            onAnimationFinished={handleAnimationFinished}
          />
        ) : (
          <Skeleton className="size-full rounded-none" />
        )}
      </div>
      {info ? (
        <ModelControls
          info={info}
          drivenParts={drivenParts}
          sceneConfig={sceneConfig}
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
