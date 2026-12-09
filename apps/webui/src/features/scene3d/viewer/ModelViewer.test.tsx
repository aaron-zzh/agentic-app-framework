/**
 * 共享 ModelViewer 单元测试（AAF-131 #13103）。
 *
 * jsdom 无 WebGL：R3F Canvas 替换为普通容器，drei 的 useGLTF / useAnimations / CameraControls 替换为
 * 由真实 three 对象构造的假模型、可观测的动画动作与相机控制。three 内置标签（group、primitive、灯光）
 * 会落到 DOM 上，相关的未知标签告警在本文件内过滤。
 * @author AaronZZH & Kiro
 */

import { act, fireEvent, render, screen } from "@testing-library/react"
import { type ReactNode, type Ref, useImperativeHandle } from "react"
import * as THREE from "three"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ModelViewer } from "./ModelViewer"
import { bindModel, type LoadedGltf, pickPart } from "./model-binding"

interface FakeAction {
  reset: ReturnType<typeof vi.fn>
  setLoop: ReturnType<typeof vi.fn>
  fadeIn: ReturnType<typeof vi.fn>
  fadeOut: ReturnType<typeof vi.fn>
  play: ReturnType<typeof vi.fn>
  clampWhenFinished: boolean
  getClip: () => { name: string }
}

const fake = vi.hoisted(() => ({
  gltf: null as unknown,
  actions: {} as Record<string, unknown>,
  mixer: null as unknown,
  controls: { setLookAt: vi.fn(), fitToBox: vi.fn() },
  frame: null as ((state: unknown, delta: number) => void) | null,
  /** 最近一次 SkeletonUtils 克隆出的根节点，即画布中渲染的模型 */
  root: null as unknown
}))

vi.mock("three/examples/jsm/utils/SkeletonUtils.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three/examples/jsm/utils/SkeletonUtils.js")>()
  return {
    ...actual,
    clone: (source: THREE.Object3D) => {
      const cloned = actual.clone(source)
      fake.root = cloned
      return cloned
    }
  }
})

vi.mock("@react-three/fiber", () => ({
  Canvas: ({
    children,
    onPointerMissed
  }: {
    children: ReactNode
    onPointerMissed?: () => void
  }) => (
    <div data-testid="canvas">
      <button type="button" onClick={() => onPointerMissed?.()}>
        点空白
      </button>
      {children}
    </div>
  ),
  useFrame: (callback: (state: unknown, delta: number) => void) => {
    fake.frame = callback
  }
}))

vi.mock("@react-three/drei", () => {
  const useGLTF = Object.assign(
    vi.fn(() => fake.gltf),
    { clear: vi.fn() }
  )
  return {
    useGLTF,
    useAnimations: () => ({ actions: fake.actions, mixer: fake.mixer }),
    CameraControls: ({ ref }: { ref?: Ref<typeof fake.controls> }) => {
      useImperativeHandle(ref, () => fake.controls)
      return null
    }
  }
})

/** 构造两部件模型：Body（材质 Main）、Head（材质 Grey，带表情 morph），另有同名的 Body 网格节点。 */
function createGltf() {
  const scene = new THREE.Group()
  const main = new THREE.MeshStandardMaterial({ name: "Main" })
  const grey = new THREE.MeshStandardMaterial({ name: "Grey" })
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const body = new THREE.Mesh(geometry, main)
  const head = new THREE.Mesh(geometry, grey)
  head.position.set(0, 2, 0)
  head.morphTargetDictionary = { Angry: 0, Surprised: 1 }
  head.morphTargetInfluences = [0, 0]
  const bodyCopy = new THREE.Mesh(geometry, main)
  scene.add(body, head, bodyCopy)

  const associations = new Map<THREE.Object3D, { nodes: number }>([
    [body, { nodes: 0 }],
    [head, { nodes: 1 }],
    [bodyCopy, { nodes: 2 }]
  ])
  return {
    scene,
    parser: {
      json: {
        nodes: [
          { name: "Body", mesh: 0 },
          { name: "Head", mesh: 1 },
          { name: "Body", mesh: 0 }
        ]
      },
      associations
    },
    materials: { Main: main, Grey: grey },
    animations: [new THREE.AnimationClip("Idle", 1, []), new THREE.AnimationClip("Wave", 1, [])]
  } as unknown as LoadedGltf
}

function createAction(name: string): FakeAction {
  const action: FakeAction = {
    reset: vi.fn(),
    setLoop: vi.fn(),
    fadeIn: vi.fn(),
    fadeOut: vi.fn(),
    play: vi.fn(),
    clampWhenFinished: false,
    getClip: () => ({ name })
  }
  action.reset.mockReturnValue(action)
  action.setLoop.mockReturnValue(action)
  action.fadeIn.mockReturnValue(action)
  action.fadeOut.mockReturnValue(action)
  action.play.mockReturnValue(action)
  return action
}

/** 部件定义按节点名匹配，同名取最后一个（与 AAF-130 行为一致），body 绑定到第三个网格 */
const BODY_PART_INDEX = 2

const PARTS = [
  { key: "body", node: "Body" },
  { key: "head", node: "Head" }
] as const

/** 取出画布中克隆模型的第 index 个网格。 */
function partMesh(index: number): THREE.Mesh {
  const mesh = (fake.root as THREE.Object3D).children[index]
  if (!(mesh instanceof THREE.Mesh)) throw new Error("部件网格不存在")
  return mesh
}

function emissiveHex(material: THREE.Material | THREE.Material[] | undefined): string {
  if (!(material instanceof THREE.MeshStandardMaterial)) throw new Error("不是标准材质")
  return material.emissive.getHexString()
}

// biome-ignore lint/suspicious/noConsole: 保留原 console.error，只过滤 three 标签告警
const originalConsoleError = console.error

beforeEach(() => {
  fake.gltf = createGltf()
  fake.actions = { Idle: createAction("Idle"), Wave: createAction("Wave") }
  fake.mixer = new THREE.EventDispatcher()
  fake.controls.setLookAt.mockClear()
  fake.controls.fitToBox.mockClear()
  // three 内置标签渲染到 DOM 时 React 会告警，过滤这类与被测逻辑无关的输出
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    const message = String(args[0])
    if (
      message.includes("is unrecognized in this browser") ||
      message.includes("incorrect casing")
    ) {
      return
    }
    originalConsoleError(...args)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("ModelViewer", () => {
  it("Given 受控高亮、选中、隐藏与材质覆盖 When 渲染与更新 Then 作用到克隆模型且不影响原模型", () => {
    const gltf = fake.gltf as LoadedGltf
    const { rerender } = render(
      <ModelViewer
        url="/model.glb"
        parts={PARTS}
        highlighted={["body"]}
        selected="head"
        hidden={["head"]}
        materialOverrides={{ body: "Grey" }}
      />
    )
    const body = partMesh(BODY_PART_INDEX)
    const head = partMesh(1)
    const headMaterial = head.material

    expect((body.material as THREE.Material).name).toBe("Grey")
    expect(body.material).not.toBe(gltf.materials.Grey)
    expect(emissiveHex(body.material)).toBe("d946ef")
    expect(emissiveHex(headMaterial)).toBe("22d3ee")
    expect(head.visible).toBe(false)
    expect(emissiveHex(gltf.materials.Main)).toBe("000000")

    rerender(<ModelViewer url="/model.glb" parts={PARTS} />)

    expect((body.material as THREE.Material).name).toBe("Main")
    expect(emissiveHex(body.material)).toBe("000000")
    expect(emissiveHex(headMaterial)).toBe("000000")
    expect(head.visible).toBe(true)
  })

  it("Given 非循环动画 When 播放并结束 Then 单次播放并回调动画名", () => {
    const onAnimationFinished = vi.fn()
    render(
      <ModelViewer
        url="/model.glb"
        animation={{ key: "Wave", seq: 1 }}
        animationLoops={{ Wave: false }}
        onAnimationFinished={onAnimationFinished}
      />
    )
    const wave = fake.actions.Wave as FakeAction

    expect(wave.setLoop).toHaveBeenCalledWith(THREE.LoopOnce, Number.POSITIVE_INFINITY)
    expect(wave.clampWhenFinished).toBe(true)
    expect(wave.play).toHaveBeenCalled()

    act(() => {
      ;(fake.mixer as THREE.EventDispatcher<{ finished: { action: FakeAction } }>).dispatchEvent({
        type: "finished",
        action: wave
      })
    })

    expect(onAnimationFinished).toHaveBeenCalledWith("Wave")
  })

  it("Given 同名动画序号递增 When 重新渲染 Then 重播；切换为 null Then 淡出", () => {
    const { rerender } = render(
      <ModelViewer url="/model.glb" animation={{ key: "Wave", seq: 1 }} />
    )
    const wave = fake.actions.Wave as FakeAction
    rerender(<ModelViewer url="/model.glb" animation={{ key: "Wave", seq: 2 }} />)

    expect(wave.reset).toHaveBeenCalledTimes(2)
    expect(wave.setLoop).toHaveBeenLastCalledWith(THREE.LoopRepeat, Number.POSITIVE_INFINITY)

    rerender(<ModelViewer url="/model.glb" animation={null} />)

    expect(wave.fadeOut).toHaveBeenCalled()
  })

  it("Given 相机目标 When 渲染 Then 框选目标；给定视角且无目标 Then 回到固定视角", () => {
    const view = {
      position: [-5, 3, 10] as [number, number, number],
      target: [0, 2, 0] as [number, number, number]
    }
    const { rerender } = render(<ModelViewer url="/model.glb" parts={PARTS} view={view} />)

    expect(fake.controls.setLookAt).toHaveBeenCalledWith(-5, 3, 10, 0, 2, 0, true)

    rerender(
      <ModelViewer
        url="/model.glb"
        parts={PARTS}
        view={view}
        cameraTarget={{ targets: ["head"], seq: 1 }}
      />
    )

    expect(fake.controls.fitToBox).toHaveBeenCalledTimes(1)
  })

  it("Given 未给视角 When 渲染 Then 按整个模型自动取景", () => {
    render(<ModelViewer url="/model.glb" />)

    expect(fake.controls.setLookAt).not.toHaveBeenCalled()
    expect(fake.controls.fitToBox).toHaveBeenCalledTimes(1)
  })

  it("Given 未传部件定义 When 加载完成 Then onLoad 返回模型自带的部件、材质、动画与表情", () => {
    const onLoad = vi.fn()
    render(<ModelViewer url="/model.glb" onLoad={onLoad} />)

    expect(onLoad).toHaveBeenCalledWith({
      parts: [
        { key: "Body", name: "Body", materials: ["Main"] },
        { key: "Head", name: "Head", materials: ["Grey"] },
        { key: "Body#2", name: "Body", materials: ["Main"] }
      ],
      animations: ["Idle", "Wave"],
      expressions: ["Angry", "Surprised"]
    })
  })

  it("Given 表情 When 逐帧推进 Then morph 权重趋向目标表情", () => {
    render(<ModelViewer url="/model.glb" expression="Angry" />)
    const head = partMesh(1)

    act(() => fake.frame?.({}, 1))

    expect(head.morphTargetInfluences?.[0]).toBeGreaterThan(0.99)
    expect(head.morphTargetInfluences?.[1]).toBe(0)
  })

  it("Given 点击空白 When 触发 pointer missed Then 回调取消选中", () => {
    const onSelect = vi.fn()
    render(<ModelViewer url="/model.glb" onSelect={onSelect} />)

    fireEvent.click(screen.getByText("点空白"))

    expect(onSelect).toHaveBeenCalledWith(null)
  })

  it("Given 卸载 When 清理 Then 释放克隆材质与材质覆盖", () => {
    const { unmount } = render(
      <ModelViewer url="/model.glb" parts={PARTS} materialOverrides={{ body: "Grey" }} />
    )
    const override = partMesh(BODY_PART_INDEX).material as THREE.Material
    const base = partMesh(1).material as THREE.Material
    const overrideDispose = vi.spyOn(override, "dispose")
    const baseDispose = vi.spyOn(base, "dispose")

    unmount()

    expect(overrideDispose).toHaveBeenCalled()
    expect(baseDispose).toHaveBeenCalled()
  })
})

describe("pickPart", () => {
  it("Given 命中部件网格 When 可见 Then 返回部件 key；隐藏或非部件 Then 返回 null", () => {
    const binding = bindModel(createGltf(), PARTS)
    const body = binding.root.children[BODY_PART_INDEX] as THREE.Object3D
    const other = new THREE.Mesh()

    expect(pickPart(binding, body, new Set())).toBe("body")
    expect(pickPart(binding, body, new Set(["body"]))).toBeNull()
    expect(pickPart(binding, other, new Set())).toBeNull()
  })
})
