"use client"

/**
 * 3D 场景画布（AAF-130 #13011；AAF-131 #13103 改为薄封装；AAF-133 #S5 改读资产）：把场景 store 状态映射为共享
 * ModelViewer 的 props，点选、点空白与动画结束回调写回 store。渲染与模型绑定见 `viewer/ModelViewer`。
 *
 * 模型文件经场景文件接口带鉴权取得 blob，再由 `useModelBlobUrl` 转为 objectURL；部件 key 即网格节点名。
 * 仅客户端渲染，页面需以 `next/dynamic`（ssr: false）引入。
 *
 * @example
 * <SceneCanvas manifest={manifest} className="h-full" />
 *
 * @author AaronZZH & Kiro
 */

import { useCallback, useEffect, useMemo } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  isSceneAssetUnavailable,
  type SceneManifest,
  useSceneAssetFile
} from "@/lib/api/rest/scene3d"
import { cn } from "@/lib/utils/index"
import { useSceneStore } from "./scene-store"
import { ModelViewer, type ModelViewerView } from "./viewer/ModelViewer"
import { useModelBlobUrl } from "./viewer/use-model-blob-url"

/** 3D 场景页相机距离限制；初始视角按模型包围盒自动取景 */
const SCENE_VIEW: ModelViewerView = {
  minDistance: 2,
  maxDistance: 30
}

const handleSelect = (key: string | null) => useSceneStore.getState().selectPart(key)

export interface SceneCanvasProps {
  manifest: SceneManifest
  className?: string
}

export function SceneCanvas({ manifest, className }: SceneCanvasProps) {
  const animation = useSceneStore((s) => s.animation)
  const expression = useSceneStore((s) => s.expression)
  const highlighted = useSceneStore((s) => s.highlighted)
  const selected = useSceneStore((s) => s.selected)
  const hidden = useSceneStore((s) => s.hidden)
  const materialOverrides = useSceneStore((s) => s.materialOverrides)
  const cameraTarget = useSceneStore((s) => s.cameraTarget)

  const file = useSceneAssetFile(manifest.assetId)
  const url = useModelBlobUrl(file.data)

  // 部件 key 即 glTF 网格节点名（解析概要 partNodes），绑定按同名节点建立
  const parts = useMemo(
    () => manifest.parts.map((part) => ({ key: part.key, node: part.key })),
    [manifest.parts]
  )
  const animationLoops = useMemo(
    () => Object.fromEntries(manifest.animations.map((a) => [a.key, a.loop])),
    [manifest.animations]
  )
  // 非循环动画播完回到待机；holdOnFinish 的动画（倒地、坐下）停在最后一帧，直到播放下一个动画
  const handleAnimationFinished = useCallback(
    (key: string) => {
      const held = manifest.animations.some((a) => a.key === key && a.holdOnFinish)
      if (!held) useSceneStore.getState().finishAnimation(key)
    },
    [manifest.animations]
  )

  // 挂载或切换资产即回到初始状态并允许该资产的指令执行；卸载后指令只显示卡片
  useEffect(() => {
    const store = useSceneStore.getState()
    store.mount(manifest.assetId)
    return () => store.unmount()
  }, [manifest.assetId])

  if (file.isError) {
    const unavailable = isSceneAssetUnavailable(file.error)
    return (
      <div className={cn("flex size-full items-center justify-center p-6", className)}>
        <Alert variant="destructive" className="max-w-md">
          <AlertTitle>{unavailable ? "模型文件不可用" : "模型文件加载失败"}</AlertTitle>
          <AlertDescription>
            {unavailable ? "该资产已删除或不属于当前工作区，请选择其他资产" : "请稍后重试"}
          </AlertDescription>
          {unavailable ? null : (
            <Button variant="outline" size="xs" className="mt-2" onClick={() => file.refetch()}>
              重试
            </Button>
          )}
        </Alert>
      </div>
    )
  }

  if (!url) return <Skeleton className={cn("size-full rounded-none", className)} />

  return (
    <ModelViewer
      url={url}
      parts={parts}
      animation={animation}
      animationLoops={animationLoops}
      expression={expression}
      highlighted={highlighted}
      selected={selected}
      hidden={hidden}
      materialOverrides={materialOverrides}
      cameraTarget={cameraTarget}
      view={SCENE_VIEW}
      onSelect={handleSelect}
      onAnimationFinished={handleAnimationFinished}
      className={className}
    />
  )
}
