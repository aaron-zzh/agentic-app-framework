"use client"

/**
 * 共享 3D 模型查看器（AAF-131 #13103，抽取自 AAF-130 SceneCanvas）：受控组件。
 *
 * 画布、相机控制、动画播放、表情、高亮、点选、显示隐藏与材质覆盖全部由 props 驱动，
 * 交互结果经回调抛出，不读写任何全局 store。3D 场景页（SceneCanvas）与知识库资产预览共用。
 *
 * 未传 `view.position` 时按模型包围盒自动取景（适合任意尺寸的资产）；传入时使用固定初始视角。地面网格随模型尺寸缩放。
 * 仅客户端渲染，引入方需以 `next/dynamic`（ssr: false）加载。
 *
 * @example
 * <ModelViewer
 *   url={url}
 *   animation={{ key: "Wave", seq: 1 }}
 *   selected={selected}
 *   onSelect={setSelected}
 *   onLoad={setInfo}
 * />
 *
 * @author AaronZZH & Kiro
 */

import { CameraControls } from "@react-three/drei"
import { Canvas, type ThreeEvent, useFrame } from "@react-three/fiber"
import { type ComponentRef, type RefObject, Suspense, useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import { cn } from "@/lib/utils/index"
import { type ModelInfo, type ModelPartDef, pickPart } from "./model-binding"
import { useModelScene } from "./use-model-scene"

type CameraControlsRef = ComponentRef<typeof CameraControls>

/** 动画指令：seq 递增用于同名动画重播。 */
export interface ModelAnimationState {
  key: string
  seq: number
}

/** 相机目标：空数组表示回到初始视角（或自动取景）。 */
export interface ModelCameraTarget {
  targets: readonly string[]
  seq: number
}

/** 初始视角与相机距离限制；未给 position/target 时按模型包围盒自动取景。 */
export interface ModelViewerView {
  position?: [number, number, number]
  target?: [number, number, number]
  minDistance?: number
  maxDistance?: number
}

export interface ModelViewerProps {
  url: string
  /** 部件定义；缺省时取模型全部网格节点，key 为节点名 */
  parts?: readonly ModelPartDef[]
  /** 当前动画；null 表示不播放 */
  animation?: ModelAnimationState | null
  /** 动画是否循环，缺省循环 */
  animationLoops?: Readonly<Record<string, boolean>>
  expression?: string | null
  highlighted?: readonly string[]
  selected?: string | null
  hidden?: readonly string[]
  /** 部件 key → 模型材质名 */
  materialOverrides?: Readonly<Record<string, string>>
  cameraTarget?: ModelCameraTarget
  view?: ModelViewerView
  onSelect?: (key: string | null) => void
  /** 非循环动画播放结束 */
  onAnimationFinished?: (key: string) => void
  /** 模型加载并绑定完成 */
  onLoad?: (info: ModelInfo) => void
  className?: string
}

const FADE_SECONDS = 0.3
/** 高亮用品红：与常见模型的金黄、灰色材质对比明显（RobotExpressive 主材质为 #ca9337） */
const HIGHLIGHT_COLOR = new THREE.Color("#d946ef")
const SELECTED_COLOR = new THREE.Color("#22d3ee")
/** 自动取景时模型占画面的比例（按高度与水平宽度中较紧的一边），越大模型越大 */
const FIT_FILL = 0.9
/** 自动取景的观察方向：前方偏右上 */
const FIT_DIRECTION = new THREE.Vector3(0.45, 0.3, 1).normalize()
/** 地面网格边长相对模型水平最大边长的倍数，及网格格数 */
const GRID_SIZE_RATIO = 3
const GRID_DIVISIONS = 20
/** 自动取景时的初始相机位置（随后按包围盒调整） */
const FIT_CAMERA: [number, number, number] = [3, 2, 5]
const EMPTY_KEYS: readonly string[] = []
const EMPTY_RECORD: Readonly<Record<string, string>> = {}
const EMPTY_LOOPS: Readonly<Record<string, boolean>> = {}
const NO_CAMERA_TARGET: ModelCameraTarget = { targets: EMPTY_KEYS, seq: 0 }

interface EmissiveSnapshot {
  color: THREE.Color
  intensity: number
}

function setEmissive(
  material: THREE.Material,
  snapshots: WeakMap<THREE.Material, EmissiveSnapshot>,
  color: THREE.Color | null
) {
  if (!(material instanceof THREE.MeshStandardMaterial)) return
  let snapshot = snapshots.get(material)
  if (!snapshot) {
    snapshot = { color: material.emissive.clone(), intensity: material.emissiveIntensity }
    snapshots.set(material, snapshot)
  }
  if (color) {
    material.emissive.copy(color)
    material.emissiveIntensity = 1
  } else {
    material.emissive.copy(snapshot.color)
    material.emissiveIntensity = snapshot.intensity
  }
}

/**
 * 模型实际可见范围的包围盒。
 * 蒙皮网格不能用几何包围盒：SkeletonUtils 克隆后，按蒙皮顶点（含 precise 模式）算出的范围会被骨架缩放放大数十倍
 * （RobotExpressive 手部节点与骨架各缩放 100），因此改用其骨骼的世界坐标；普通网格用几何包围盒乘世界矩阵。
 */
function modelBounds(object: THREE.Object3D): THREE.Box3 {
  object.updateWorldMatrix(true, true)
  const box = new THREE.Box3()
  const meshBox = new THREE.Box3()
  const point = new THREE.Vector3()
  object.traverse((child) => {
    if (child instanceof THREE.SkinnedMesh) {
      for (const bone of child.skeleton.bones) box.expandByPoint(bone.getWorldPosition(point))
      return
    }
    if (child instanceof THREE.Mesh) {
      const geometry = child.geometry
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      if (!geometry.boundingBox) return
      meshBox.copy(geometry.boundingBox).applyMatrix4(child.matrixWorld)
      box.union(meshBox)
    }
  })
  return box
}

/** 保存最新回调，供长期订阅的事件读取，避免回调变化导致重新订阅。 */
function useLatest<T>(value: T) {
  const ref = useRef(value)
  useEffect(() => {
    ref.current = value
  })
  return ref
}

interface ModelContentProps
  extends Omit<ModelViewerProps, "className" | "cameraTarget" | "view" | "onSelect"> {
  cameraTarget: ModelCameraTarget
  view: ModelViewerView | undefined
  controlsRef: RefObject<CameraControlsRef | null>
  onSelect: ((key: string | null) => void) | undefined
}

function ModelContent({
  url,
  parts,
  animation = null,
  animationLoops = EMPTY_LOOPS,
  expression = null,
  highlighted = EMPTY_KEYS,
  selected = null,
  hidden = EMPTY_KEYS,
  materialOverrides = EMPTY_RECORD,
  cameraTarget,
  view,
  controlsRef,
  onSelect,
  onAnimationFinished,
  onLoad
}: ModelContentProps) {
  const { gltf, binding, info, groupRef, actions, mixer } = useModelScene(url, parts)
  const currentActionRef = useRef<THREE.AnimationAction | null>(null)
  const overrideCacheRef = useRef(new Map<string, THREE.Material>())
  const emissiveSnapshotsRef = useRef(new WeakMap<THREE.Material, EmissiveSnapshot>())
  const onFinishedRef = useLatest(onAnimationFinished)
  const onLoadRef = useLatest(onLoad)
  const hiddenSet = useMemo(() => new Set(hidden), [hidden])
  // 地面网格随模型尺寸缩放，贴住模型底部（按绑定时的静止姿态计算）
  const ground = useMemo(() => {
    const box = modelBounds(binding.root)
    if (box.isEmpty()) return null
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const extent = Math.max(size.x, size.z, size.y * 0.5)
    return {
      size: Math.max(extent * GRID_SIZE_RATIO, 1),
      position: [center.x, box.min.y, center.z] as [number, number, number]
    }
  }, [binding])

  useEffect(() => {
    onLoadRef.current?.(info)
  }, [info, onLoadRef])

  // 卸载或重新绑定时释放材质覆盖的克隆
  // biome-ignore lint/correctness/useExhaustiveDependencies: 绑定变化时旧克隆失效，需随 binding 重新执行清理
  useEffect(() => {
    const overrideCache = overrideCacheRef.current
    return () => {
      for (const material of overrideCache.values()) material.dispose()
      overrideCache.clear()
    }
  }, [binding])

  // 动画：按 animationLoops 决定循环；null 时淡出当前动画
  useEffect(() => {
    const previous = currentActionRef.current
    if (!animation) {
      previous?.fadeOut(FADE_SECONDS)
      currentActionRef.current = null
      return
    }
    const next = actions[animation.key]
    if (!next) return
    const loop = animationLoops[animation.key] ?? true
    next.reset()
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Number.POSITIVE_INFINITY)
    next.clampWhenFinished = !loop
    if (previous && previous !== next) previous.fadeOut(FADE_SECONDS)
    next.fadeIn(FADE_SECONDS).play()
    currentActionRef.current = next
  }, [actions, animation, animationLoops])

  useEffect(() => {
    const onFinished = (event: { action: THREE.AnimationAction }) => {
      onFinishedRef.current?.(event.action.getClip().name)
    }
    mixer.addEventListener("finished", onFinished)
    return () => mixer.removeEventListener("finished", onFinished)
  }, [mixer, onFinishedRef])

  // 材质覆盖与高亮：目标部件材质替换为模型材质的独立克隆，高亮/选中改 emissive
  useEffect(() => {
    const highlightedSet = new Set(highlighted)
    for (const part of binding.parts.values()) {
      const overrideKey = materialOverrides[part.key]
      const source = overrideKey ? gltf.materials[overrideKey] : undefined
      const color =
        part.key === selected
          ? SELECTED_COLOR
          : highlightedSet.has(part.key)
            ? HIGHLIGHT_COLOR
            : null
      for (const mesh of part.meshes) {
        const base = binding.baseMaterials.get(mesh)
        if (!base) continue
        let material = base
        if (source && overrideKey) {
          const cacheKey = `${mesh.uuid}:${overrideKey}`
          let override = overrideCacheRef.current.get(cacheKey)
          if (!override) {
            override = source.clone()
            overrideCacheRef.current.set(cacheKey, override)
          }
          material = override
        }
        mesh.material = material
        setEmissive(material, emissiveSnapshotsRef.current, color)
      }
    }
  }, [binding, gltf.materials, highlighted, selected, materialOverrides])

  // 显示隐藏
  useEffect(() => {
    for (const part of binding.parts.values()) part.root.visible = !hiddenSet.has(part.key)
  }, [binding, hiddenSet])

  // 相机：有目标时框选目标部件；无目标时回到固定视角，未给视角则按整个模型取景
  useEffect(() => {
    const controls = controlsRef.current
    if (!controls) return
    const box = new THREE.Box3()
    for (const key of cameraTarget.targets) {
      const part = binding.parts.get(key)
      if (part) box.union(modelBounds(part.root))
    }
    if (box.isEmpty() && view?.position && view.target) {
      void controls.setLookAt(...view.position, ...view.target, true)
      return
    }
    if (box.isEmpty()) box.copy(modelBounds(binding.root))
    if (box.isEmpty()) return
    const camera = controls.camera
    if (!(camera instanceof THREE.PerspectiveCamera)) {
      void controls.fitToBox(box, true)
      return
    }
    // 按视角计算距离，使模型高度或水平宽度占画面 FIT_FILL
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    const halfV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
    const halfH = halfV * camera.aspect
    const horizontal = Math.max(size.x, size.z)
    const distance = Math.max(size.y / 2 / (FIT_FILL * halfV), horizontal / 2 / (FIT_FILL * halfH))
    const position = center.clone().addScaledVector(FIT_DIRECTION, distance)
    void controls.setLookAt(position.x, position.y, position.z, center.x, center.y, center.z, true)
  }, [binding, cameraTarget, controlsRef, view])

  // 表情：平滑过渡到目标 morph 权重
  useFrame((_, delta) => {
    const factor = 1 - Math.exp(-delta * 10)
    for (const mesh of binding.morphMeshes) {
      const dictionary = mesh.morphTargetDictionary
      const influences = mesh.morphTargetInfluences
      if (!dictionary || !influences) continue
      for (const [name, index] of Object.entries(dictionary)) {
        const target = name === expression ? 1 : 0
        influences[index] = THREE.MathUtils.lerp(influences[index] ?? 0, target, factor)
      }
    }
  })

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    const key = pickPart(binding, event.object, hiddenSet)
    if (!key) return
    event.stopPropagation()
    onSelect?.(key)
  }

  return (
    <group ref={groupRef}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: R3F 三维对象的射线点击事件，不是 DOM 元素 */}
      <primitive object={binding.root} onClick={handleClick} />
      {ground && (
        <gridHelper
          args={[ground.size, GRID_DIVISIONS, "#888888", "#444444"]}
          position={ground.position}
        />
      )}
    </group>
  )
}

export function ModelViewer({
  className,
  cameraTarget = NO_CAMERA_TARGET,
  view,
  onSelect,
  ...props
}: ModelViewerProps) {
  const controlsRef = useRef<CameraControlsRef>(null)
  const camera = view?.position
    ? { position: view.position, fov: 45, near: 0.25, far: 100 }
    : { position: FIT_CAMERA, fov: 45, near: 0.01, far: 1000 }
  // 未给定的距离限制不传入，保持 camera-controls 默认值
  const distanceLimits = {
    ...(view?.minDistance !== undefined ? { minDistance: view.minDistance } : {}),
    ...(view?.maxDistance !== undefined ? { maxDistance: view.maxDistance } : {})
  }

  return (
    <div className={cn("relative size-full overflow-hidden", className)}>
      <Canvas camera={camera} gl={{ antialias: true }} onPointerMissed={() => onSelect?.(null)}>
        <hemisphereLight args={["#ffffff", "#8d8d8d", 3]} position={[0, 20, 0]} />
        <directionalLight position={[0, 20, 10]} intensity={3} />
        <CameraControls ref={controlsRef} makeDefault {...distanceLimits} />
        <Suspense fallback={null}>
          <ModelContent
            {...props}
            cameraTarget={cameraTarget}
            view={view}
            controlsRef={controlsRef}
            onSelect={onSelect}
          />
        </Suspense>
      </Canvas>
    </div>
  )
}
