/**
 * SceneCanvas 包装层单元测试（AAF-131 #13103）：场景 store 状态映射为 ModelViewer props，回调写回 store。
 * @author AaronZZH & Kiro
 */

import { act, render } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { SceneManifest } from "@/lib/api/rest/scene3d"
import { SceneCanvas } from "./SceneCanvas"
import { useSceneStore } from "./scene-store"
import type { ModelViewerProps } from "./viewer/ModelViewer"

const viewer = vi.hoisted(() => ({ props: null as unknown }))
const MODEL_BLOB = vi.hoisted(() => new Blob(["glb"]))

vi.mock("./viewer/ModelViewer", () => ({
  ModelViewer: (props: unknown) => {
    viewer.props = props
    return null
  }
}))

// 模型文件经场景文件接口取得 blob，再转为 objectURL；此处只验证映射，不发请求
vi.mock("@/lib/api/rest/scene3d", () => ({
  isSceneAssetUnavailable: () => false,
  useSceneAssetFile: () => ({ data: MODEL_BLOB, isError: false, error: null })
}))

vi.mock("./viewer/use-model-blob-url", () => ({
  useModelBlobUrl: () => "blob:scene-model"
}))

function lastProps(): ModelViewerProps {
  return viewer.props as ModelViewerProps
}

const MANIFEST: SceneManifest = {
  assetId: "robot",
  name: "机器人",
  model: "/api/scene3d/assets/robot/file",
  parts: [
    {
      key: "Head",
      name: "头部",
      parent: null,
      materials: ["Main"],
      supplier: "s1",
      assembly: "a1",
      version: "v1",
      replaces: [],
      description: ""
    }
  ],
  materials: [{ key: "Main", name: "主材质", category: "", description: "" }],
  animations: [
    { key: "Idle", name: "待机", loop: true, holdOnFinish: false, drivesParts: [] },
    { key: "Wave", name: "挥手", loop: false, holdOnFinish: false, drivesParts: ["Head"] }
  ],
  expressions: [{ key: "Angry", name: "生气" }],
  suppliers: [],
  assemblies: []
}

beforeEach(() => {
  viewer.props = null
  useSceneStore.getState().unmount()
})

describe("SceneCanvas", () => {
  it("Given 挂载 When 渲染 Then 场景挂载并把清单映射为部件定义、循环表与固定视角", () => {
    render(<SceneCanvas manifest={MANIFEST} />)
    const props = lastProps()

    expect(useSceneStore.getState().mountedAssetId).toBe("robot")
    expect(props.url).toBe("blob:scene-model")
    expect(props.parts).toEqual([{ key: "Head", node: "Head" }])
    expect(props.animationLoops).toEqual({ Idle: true, Wave: false })
    expect(props.animation?.key).toBe("Idle")
    expect(props.view).toEqual({
      minDistance: 2,
      maxDistance: 30
    })
  })

  it("Given store 状态变化 When 重新渲染 Then 对应 props 同步", () => {
    render(<SceneCanvas manifest={MANIFEST} />)

    act(() => {
      const store = useSceneStore.getState()
      store.playAnimation("Wave")
      store.setExpression("Angry")
      // 手动点选会清除指令高亮，所以先选中再高亮
      store.selectPart("Head")
      store.highlight(["Head"])
      store.setVisible(["Head"], false)
      store.setMaterial(["Head"], "Main")
      store.focus(["Head"])
    })
    const state = useSceneStore.getState()
    const props = lastProps()

    expect(props.animation).toEqual(state.animation)
    expect(props.expression).toBe("Angry")
    expect(props.highlighted).toEqual(["Head"])
    expect(props.selected).toBe("Head")
    expect(props.hidden).toEqual(["Head"])
    expect(props.materialOverrides).toEqual({ Head: "Main" })
    expect(props.cameraTarget).toEqual(state.cameraTarget)
  })

  it("Given 画布回调 When 点选、点空白、动画结束 Then 写回 store", () => {
    render(<SceneCanvas manifest={MANIFEST} />)

    act(() => lastProps().onSelect?.("Head"))
    expect(useSceneStore.getState().selected).toBe("Head")

    act(() => lastProps().onSelect?.(null))
    expect(useSceneStore.getState().selected).toBeNull()

    act(() => useSceneStore.getState().playAnimation("Wave"))
    act(() => lastProps().onAnimationFinished?.("Wave"))
    expect(useSceneStore.getState().animation.key).toBe("Idle")
  })

  it("Given 卸载 When 清理 Then 场景卸载，指令不再执行", () => {
    const { unmount } = render(<SceneCanvas manifest={MANIFEST} />)

    unmount()

    expect(useSceneStore.getState().mountedAssetId).toBeNull()
  })
})
