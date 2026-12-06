/**
 * 模型场景 Hook（AAF-131 #13103）：加载 glTF、克隆并绑定部件、建立动画混合器。
 *
 * 必须在 R3F `<Canvas>` 内、`<Suspense>` 边界下调用（useGLTF 会挂起）。
 * 克隆出的材质在绑定变化或卸载时释放；加载缓存由调用方按 URL 来源决定是否清理
 * （blob URL 见 useModelBlobUrl）。
 *
 * @example
 * const { binding, info, groupRef, actions, mixer } = useModelScene(url, parts)
 * return <group ref={groupRef}><primitive object={binding.root} /></group>
 *
 * @author AaronZZH & Kiro
 */

import { useAnimations, useGLTF } from "@react-three/drei"
import { type RefObject, useEffect, useMemo, useRef } from "react"
import type * as THREE from "three"
import {
  bindModel,
  describeModel,
  type LoadedGltf,
  type ModelBinding,
  type ModelInfo,
  type ModelPartDef
} from "./model-binding"

export interface ModelScene {
  gltf: LoadedGltf
  binding: ModelBinding
  info: ModelInfo
  /** 动画混合器的根，需挂到包裹模型的 group 上 */
  groupRef: RefObject<THREE.Group | null>
  actions: Record<string, THREE.AnimationAction | null>
  mixer: THREE.AnimationMixer
}

export function useModelScene(url: string, parts?: readonly ModelPartDef[]): ModelScene {
  const gltf = useGLTF(url)
  const binding = useMemo(() => bindModel(gltf, parts), [gltf, parts])
  const info = useMemo(() => describeModel(gltf, binding), [gltf, binding])
  const groupRef = useRef<THREE.Group>(null)
  const { actions, mixer } = useAnimations(gltf.animations, groupRef)

  // 卸载或重新绑定时释放克隆出的材质
  useEffect(
    () => () => {
      for (const material of binding.baseMaterials.values()) material.dispose()
    },
    [binding]
  )

  return { gltf, binding, info, groupRef, actions, mixer }
}
