/**
 * 场景清单与模型一致性校验（AAF-130 #13007 前端部分）。
 *
 * 直接解析 glb 二进制头读取 JSON chunk，不依赖 GLTFLoader；
 * 断言后端清单中的部件节点、部件材质、动画、表情与材质 key 都存在于模型中。
 * @author AaronZZH & Kiro
 */

import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import type { SceneManifest } from "@/lib/api/rest/scene3d"

const WEBUI_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..")
const MANIFEST_PATH = path.resolve(
  WEBUI_ROOT,
  "../service/aaf-api/src/main/resources/scene3d/robot/manifest.json"
)

interface GltfJson {
  nodes: { name?: string; mesh?: number }[]
  meshes: {
    name?: string
    primitives: { material?: number }[]
    extras?: { targetNames?: string[] }
  }[]
  materials: { name?: string }[]
  animations: { name?: string }[]
}

const GLB_MAGIC = 0x46546c67 // "glTF"
const JSON_CHUNK = 0x4e4f534a // "JSON"

/** 解析 glb：12 字节文件头 + 首个 chunk（长度、类型、JSON 内容）。 */
function readGlbJson(file: string): GltfJson {
  const buffer = readFileSync(file)
  if (buffer.readUInt32LE(0) !== GLB_MAGIC) throw new Error(`${file} 不是 glb 文件`)
  const chunkLength = buffer.readUInt32LE(12)
  if (buffer.readUInt32LE(16) !== JSON_CHUNK) throw new Error(`${file} 首个 chunk 不是 JSON`)
  return JSON.parse(buffer.subarray(20, 20 + chunkLength).toString("utf8")) as GltfJson
}

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as SceneManifest
const gltf = readGlbJson(path.join(WEBUI_ROOT, "public", manifest.model))

describe("场景清单与 RobotExpressive.glb 一致", () => {
  it("Given 清单部件 When 查找模型网格节点 Then 每个 part.node 都是带网格的节点", () => {
    const meshNodes = new Set(
      gltf.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name ?? "")
    )
    const missing = manifest.parts.filter((p) => !meshNodes.has(p.node)).map((p) => p.node)

    expect(missing).toEqual([])
  })

  it("Given 清单部件材质 When 对照节点网格材质 Then 与模型一致", () => {
    for (const part of manifest.parts) {
      const node = gltf.nodes.find((n) => n.name === part.node && n.mesh !== undefined)
      const mesh = node?.mesh !== undefined ? gltf.meshes[node.mesh] : undefined
      const materials = new Set(
        (mesh?.primitives ?? []).map((p) =>
          p.material !== undefined ? gltf.materials[p.material]?.name : undefined
        )
      )

      expect(new Set(part.materials), part.key).toEqual(materials)
    }
  })

  it("Given 清单动画 When 对照模型动画 Then 每个 animation key 都存在", () => {
    const clips = new Set(gltf.animations.map((a) => a.name))

    expect(manifest.animations.filter((a) => !clips.has(a.key)).map((a) => a.key)).toEqual([])
  })

  it("Given 清单表情 When 对照 morph target Then 每个 expression key 都存在", () => {
    const targets = new Set(gltf.meshes.flatMap((m) => m.extras?.targetNames ?? []))

    expect(manifest.expressions.filter((e) => !targets.has(e.key)).map((e) => e.key)).toEqual([])
  })

  it("Given 清单材质 When 对照模型材质 Then 每个 material key 都存在", () => {
    const materials = new Set(gltf.materials.map((m) => m.name))

    expect(manifest.materials.filter((m) => !materials.has(m.key)).map((m) => m.key)).toEqual([])
  })
})
