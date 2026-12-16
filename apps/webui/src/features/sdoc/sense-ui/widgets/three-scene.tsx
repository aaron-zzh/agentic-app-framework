/**
 * 三维场景 sense.three-scene：用 React Three Fiber 在框内渲染一个内置场景（来自 /examples/threejs 的两个示例）。
 * - boxes：四个旋转方块，悬停变色，点击放大；
 * - birds：一群飞鸟模型（鹳、鹦鹉、火烈鸟），各自播放振翅动画并绕圈飞；模型地址由 props.models 给出，经宿主解析为 URL。
 * 画布按元素自身的尺寸（offsetSize）建，不受分页舞台整体缩放的影响；指针坐标同样按元素本地坐标换算。
 * 这是实时特效：按帧自己推进、位置用随机数，不按外部时钟求值；逐帧渲染（录制）要换成按时间求值的版本。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { OrbitControls, useAnimations, useGLTF } from "@react-three/drei"
import { Canvas, useFrame } from "@react-three/fiber"
import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import type * as THREE from "three"
import type { AnimationClip, BufferGeometry, Material, Object3D } from "three"
import { cn } from "../core/cn"
import { useSenseUi } from "../core/provider"
import type { ThreeSceneProps } from "./three-scene.schema"

function SpinningBox(props: { position: [number, number, number] }) {
  const mesh = useRef<THREE.Mesh>(null)
  const [hovered, setHovered] = useState(false)
  const [active, setActive] = useState(false)
  useFrame(() => {
    if (mesh.current) mesh.current.rotation.x = mesh.current.rotation.y += 0.01
  })
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Three.js mesh 是三维交互对象，不适用 HTML 无障碍规则
    <mesh
      {...props}
      ref={mesh}
      scale={active ? 6 : 5}
      onClick={() => setActive((on) => !on)}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={hovered ? "hotpink" : "#2f74c0"} />
    </mesh>
  )
}

function Boxes() {
  return (
    <>
      <ambientLight intensity={Math.PI / 2} />
      <spotLight position={[10, 10, 10]} angle={0.15} penumbra={1} decay={0} intensity={Math.PI} />
      <pointLight position={[-10, -10, -10]} decay={0} intensity={Math.PI} />
      <SpinningBox position={[10, 0, 0]} />
      <SpinningBox position={[-10, 0, 0]} />
      <SpinningBox position={[0, 10, 0]} />
      <SpinningBox position={[0, -10, 0]} />
    </>
  )
}

type BirdNodes = Record<
  string,
  Object3D & {
    morphTargetDictionary?: Record<string, number>
    morphTargetInfluences?: number[]
    geometry: BufferGeometry
    material: Material
  }
>

function Bird({
  url,
  speed,
  factor,
  position,
  rotation
}: {
  url: string
  speed: number
  factor: number
  position: [number, number, number]
  rotation: [number, number, number]
}) {
  const { nodes, animations } = useGLTF(url) as unknown as {
    nodes: BirdNodes
    animations: AnimationClip[]
  }
  const { ref, mixer } = useAnimations(animations)
  const body = nodes.Object_0

  useEffect(() => {
    const clip = animations[0]
    if (ref.current && clip) mixer.clipAction(clip, ref.current).play()
  }, [mixer, animations, ref])

  useFrame((_state, delta) => {
    const group = ref.current as THREE.Group | null
    if (!group) return
    group.rotation.y += Math.sin((delta * factor) / 2) * Math.cos((delta * factor) / 2) * 1.5
    mixer.update(delta * speed)
  })

  if (!body) return null
  return (
    <group ref={ref as React.RefObject<THREE.Group>}>
      <scene name="Scene" position={position} rotation={rotation}>
        <mesh
          name="Object_0"
          morphTargetDictionary={body.morphTargetDictionary}
          morphTargetInfluences={body.morphTargetInfluences}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <bufferGeometry attach="geometry" {...body.geometry} />
          <meshStandardMaterial attach="material" {...body.material} name="Material_0_COLOR_0" />
        </mesh>
      </scene>
    </group>
  )
}

/** 三种鸟的飞行速度与绕圈快慢（对应 models 的顺序：鹳、鹦鹉、火烈鸟） */
const BIRD_KINDS = [
  { speed: 0.5, factor: () => 0.5 + Math.random() },
  { speed: 5, factor: () => 1 + Math.random() - 0.5 },
  { speed: 2, factor: () => 0.25 + Math.random() }
]

function Birds({ urls, count }: { urls: string[]; count: number }) {
  const birds = useMemo(
    () =>
      Array.from({ length: count }, (_, key) => {
        const kind = Math.floor(Math.random() * urls.length)
        const x = (15 + Math.random() * 30) * (Math.round(Math.random()) ? -1 : 1)
        const preset = BIRD_KINDS[kind] ?? BIRD_KINDS[0]
        return {
          key,
          url: urls[kind] ?? urls[0] ?? "",
          speed: preset?.speed ?? 1,
          factor: preset?.factor() ?? 1,
          position: [x, -10 + Math.random() * 20, -5 + Math.random() * 10] as [
            number,
            number,
            number
          ],
          rotation: [0, x > 0 ? Math.PI : 0, 0] as [number, number, number]
        }
      }),
    [urls, count]
  )
  return (
    <>
      <ambientLight intensity={2} />
      <pointLight position={[40, 40, 40]} />
      <Suspense fallback={null}>
        {birds.map(({ key, ...bird }) => (bird.url ? <Bird key={key} {...bird} /> : null))}
      </Suspense>
    </>
  )
}

/** 模型地址 → 可加载的 URL（经宿主解析，如加上 CDN 前缀） */
function useModelUrls(models: string[]): string[] | null {
  const { loadAsset } = useSenseUi()
  const [urls, setUrls] = useState<string[] | null>(null)
  const key = models.join("|")
  // biome-ignore lint/correctness/useExhaustiveDependencies: 按模型地址列表重新解析
  useEffect(() => {
    let alive = true
    setUrls(null)
    void Promise.all(models.map((id) => loadAsset({ source: "static", id }))).then((resolved) => {
      if (alive) setUrls(resolved.filter((url): url is string => Boolean(url)))
    })
    return () => {
      alive = false
    }
  }, [key, loadAsset])
  return urls
}

export function ThreeScene({
  preset,
  models = [],
  count = 10,
  controls = true,
  className
}: ThreeSceneProps & { className?: string }) {
  const urls = useModelUrls(preset === "birds" ? models : [])
  return (
    <div className={cn("h-full w-full", className)}>
      <Canvas camera={{ position: [0, 0, 35] }} resize={{ offsetSize: true }}>
        {preset === "boxes" ? <Boxes /> : urls && <Birds urls={urls} count={count} />}
        {controls && <OrbitControls />}
      </Canvas>
    </div>
  )
}
