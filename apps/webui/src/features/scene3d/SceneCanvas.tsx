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

import { useEffect, useMemo } from "react"
import type { SceneManifest } from "@/lib/api/rest/scene3d"
import { useSceneStore } from "./scene-store"
import { ModelViewer, type ModelViewerView } from "./viewer/ModelViewer"

/** 初始相机位置与观察点（与 three.js 官方 RobotExpressive 示例一致） */
const SCENE_VIEW: ModelViewerView = {
  position: [-5, 3, 10],
  target: [0, 2, 0],
  minDistance: 2,
  maxDistance: 30
}

const handleSelect = (key: string | null) => useSceneStore.getState().selectPart(key)
const handleAnimationFinished = (key: string) => useSceneStore.getState().finishAnimation(key)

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
