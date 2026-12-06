/**
 * glTF 模型部件绑定（AAF-131 #13103，抽取自 AAF-130 SceneCanvas）。
 *
 * 部件与模型的对应关系按 glTF 节点索引建立：RobotExpressive 中骨骼与网格节点同名（如 Torso），
 * 且 three 会去掉节点名中的 "."，按 three 对象名查找不可靠。模型经 SkeletonUtils 克隆、
 * 每个部件网格的材质独立克隆，高亮与换材质只影响当前画布实例。
 *
 * @example
 * const binding = bindModel(gltf, [{ key: "head", node: "Head" }])
 * const info = describeModel(gltf, binding)
 *
 * @author AaronZZH & Kiro
 */

import type { useGLTF } from "@react-three/drei"
import * as THREE from "three"
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js"

export type LoadedGltf = Exclude<ReturnType<typeof useGLTF>, unknown[]>

/** 部件定义：key 为业务标识，node 为 glTF 网格节点名。 */
export interface ModelPartDef {
  key: string
  node: string
}

export interface ModelPartBinding {
  key: string
  /** 显示名：glTF 节点名 */
  name: string
  root: THREE.Object3D
  meshes: THREE.Mesh[]
}

export interface ModelBinding {
  root: THREE.Object3D
  parts: Map<string, ModelPartBinding>
  /** 网格 → 部件 key，用于点击选中；嵌套部件时归属最深一层 */
  meshPart: Map<THREE.Object3D, string>
  /** 网格 → 独立克隆的原始材质 */
  baseMaterials: Map<THREE.Mesh, THREE.Material>
  /** 带表情 morph target 的网格（three 会把多 primitive 网格拆成子网格） */
  morphMeshes: THREE.Mesh[]
}

/** 已加载模型的结构信息，供预览列表展示。 */
export interface ModelInfo {
  parts: { key: string; name: string; materials: string[] }[]
  animations: string[]
  expressions: string[]
}

interface MeshNodeEntry {
  nodeIndex: number
  name: string
  path: number[]
}

/** 从 glTF JSON 读取节点名与是否为网格节点。 */
function readGltfNodes(json: unknown): { name: string; hasMesh: boolean }[] {
  if (typeof json !== "object" || json === null) return []
  const nodes: unknown = (json as { nodes?: unknown }).nodes
  if (!Array.isArray(nodes)) return []
  return nodes.map((node: unknown) => {
    const record = (typeof node === "object" && node !== null ? node : {}) as {
      name?: unknown
      mesh?: unknown
    }
    return {
      name: typeof record.name === "string" ? record.name : "",
      hasMesh: typeof record.mesh === "number"
    }
  })
}

/** 对象相对 root 的子节点下标路径，用于在克隆体中定位同一对象。 */
function pathFromRoot(root: THREE.Object3D, object: THREE.Object3D): number[] | null {
  const path: number[] = []
  let current: THREE.Object3D | null = object
  while (current && current !== root) {
    const parent: THREE.Object3D | null = current.parent
    if (!parent) return null
    path.unshift(parent.children.indexOf(current))
    current = parent
  }
  return current === root ? path : null
}

function resolvePath(root: THREE.Object3D, path: number[]): THREE.Object3D | null {
  let current: THREE.Object3D | undefined = root
  for (const index of path) {
    current = current?.children[index]
    if (!current) return null
  }
  return current ?? null
}

function collectMeshes(object: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  object.traverse((child) => {
    if (child instanceof THREE.Mesh) meshes.push(child)
  })
  return meshes
}

/** 按遍历顺序收集原始场景中的网格节点及其路径。 */
function collectMeshNodes(gltf: LoadedGltf): MeshNodeEntry[] {
  const nodes = readGltfNodes(gltf.parser.json)
  const entries: MeshNodeEntry[] = []
  gltf.scene.traverse((object) => {
    const nodeIndex = gltf.parser.associations.get(object)?.nodes
    if (nodeIndex === undefined) return
    const node = nodes[nodeIndex]
    if (!node?.hasMesh) return
    const path = pathFromRoot(gltf.scene, object)
    if (path) entries.push({ nodeIndex, name: node.name, path })
  })
  return entries
}

/** 解析部件定义：给定定义时按节点名匹配（同名取最后一个）；未给定时取全部网格节点，重名追加节点下标。 */
function resolvePartEntries(
  entries: MeshNodeEntry[],
  parts: readonly ModelPartDef[] | undefined
): { key: string; entry: MeshNodeEntry }[] {
  if (parts) {
    const byName = new Map<string, MeshNodeEntry>()
    for (const entry of entries) byName.set(entry.name, entry)
    return parts.flatMap((part) => {
      const entry = byName.get(part.node)
      return entry ? [{ key: part.key, entry }] : []
    })
  }
  const used = new Set<string>()
  return entries.map((entry) => {
    const key = used.has(entry.name) ? `${entry.name}#${entry.nodeIndex}` : entry.name
    used.add(key)
    return { key, entry }
  })
}

/** 克隆模型并建立部件绑定；每个部件网格的材质独立克隆。 */
export function bindModel(gltf: LoadedGltf, parts?: readonly ModelPartDef[]): ModelBinding {
  const resolved = resolvePartEntries(collectMeshNodes(gltf), parts)
  const root = cloneSkinned(gltf.scene)
  const partBindings = new Map<string, ModelPartBinding>()
  const meshPart = new Map<THREE.Object3D, string>()
  const baseMaterials = new Map<THREE.Mesh, THREE.Material>()
  for (const { key, entry } of resolved) {
    const partRoot = resolvePath(root, entry.path)
    if (!partRoot) continue
    const meshes = collectMeshes(partRoot)
    for (const mesh of meshes) {
      meshPart.set(mesh, key)
      if (!baseMaterials.has(mesh) && mesh.material instanceof THREE.Material) {
        const material = mesh.material.clone()
        mesh.material = material
        baseMaterials.set(mesh, material)
      }
    }
    partBindings.set(key, { key, name: entry.name, root: partRoot, meshes })
  }

  const morphMeshes = collectMeshes(root).filter(
    (mesh) => mesh.morphTargetDictionary !== undefined && mesh.morphTargetInfluences !== undefined
  )
  return { root, parts: partBindings, meshPart, baseMaterials, morphMeshes }
}

/** 从已加载模型读取部件（含材质名）、动画与表情列表。 */
export function describeModel(gltf: LoadedGltf, binding: ModelBinding): ModelInfo {
  const parts = [...binding.parts.values()].map((part) => {
    const materials = new Set<string>()
    for (const mesh of part.meshes) {
      if (binding.meshPart.get(mesh) !== part.key) continue
      const material = binding.baseMaterials.get(mesh)
      if (material?.name) materials.add(material.name)
    }
    return { key: part.key, name: part.name, materials: [...materials] }
  })
  const expressions = new Set<string>()
  for (const mesh of binding.morphMeshes) {
    for (const name of Object.keys(mesh.morphTargetDictionary ?? {})) expressions.add(name)
  }
  return {
    parts,
    animations: gltf.animations.map((clip) => clip.name),
    expressions: [...expressions]
  }
}

/** 射线命中对象对应的部件 key；隐藏部件仍会被射线命中，返回 null 以便事件落到后方可见部件。 */
export function pickPart(
  binding: ModelBinding,
  object: THREE.Object3D,
  hidden: ReadonlySet<string>
): string | null {
  const key = binding.meshPart.get(object)
  if (!key || !object.visible || hidden.has(key)) return null
  return key
}
