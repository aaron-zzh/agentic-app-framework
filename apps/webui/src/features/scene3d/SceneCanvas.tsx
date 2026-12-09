"use client"

/**
 * 3D 场景画布（AAF-130 #13011；AAF-131 #13103 改为薄封装）：把场景 store 状态映射为共享 ModelViewer 的 props，
 * 点选、点空白与动画结束回调写回 store。渲染与模型绑定见 `viewer/ModelViewer`。
 *
 * 仅客户端渲染，页面需以 `next/dynamic`（ssr: false）引入。
 *
 * @example
 * <SceneCanvas manifest={manifest} className="h-full" />
 *
 * @author AaronZZH & Kiro
 */

import { useCallback, useEffect, useMemo } from "react"
import type { SceneManifest } from "@/lib/api/rest/scene3d"
import { useSceneStore } from "./scene-store"
import { ModelViewer, type ModelViewerView } from "./viewer/ModelViewer"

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

  const parts = useMemo(
    () => manifest.parts.map((part) => ({ key: part.key, node: part.node })),
    [manifest.parts]
  )
  const animationLoops = useMemo(
    () => Object.fromEntries(manifest.animations.map((a) => [a.key, a.loop])),
    [manifest.animations]
  )
  // 非循环动画播完回到待机；holdOnFinish 的动画（倒地、坐下）停在最后一帧，直到播放下一个动画
  const handleAnimationFinished = useCallback(
    (key: string) => {
      const held = manifest.animations.some((a) => a.key === key && a.holdOnFinish === true)
      if (!held) useSceneStore.getState().finishAnimation(key)
    },
    [manifest.animations]
  )

  // 挂载即回到初始状态并允许指令执行；卸载后指令只显示卡片
  useEffect(() => {
    const store = useSceneStore.getState()
    store.mount(manifest.sceneId)
    return () => store.unmount()
  }, [manifest.sceneId])

  return (
    <ModelViewer
      url={manifest.model}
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
