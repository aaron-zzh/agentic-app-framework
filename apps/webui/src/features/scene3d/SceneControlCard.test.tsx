/**
 * scene_control 指令卡片单元测试（AAF-130 #13011）
 * @author AaronZZH & Kiro
 */

import { render, screen } from "@testing-library/react"
import { StrictMode } from "react"
import { beforeEach, describe, expect, it } from "vitest"
import { SceneControlCard } from "./SceneControlCard"
import { sceneControlToolkit } from "./scene-control-toolkit"
import { useSceneStore } from "./scene-store"

const waveResult = JSON.stringify({
  type: "scene_control",
  assetId: "robot",
  action: "PLAY_ANIMATION",
  animation: "Wave"
})

beforeEach(() => {
  useSceneStore.setState({ executedToolCallIds: [] })
  useSceneStore.getState().mount("robot")
})

describe("SceneControlCard", () => {
  it("Given 结果未到达 When 渲染 Then 不执行并显示等待", () => {
    render(<SceneControlCard toolCallId="call-1" />)

    expect(screen.getByText("等待结果")).toBeInTheDocument()
    expect(useSceneStore.getState().executedToolCallIds).toEqual([])
  })

  it("Given 非法指令 When 渲染 Then 不执行", () => {
    render(<SceneControlCard toolCallId="call-1" result="部件 Tail 不在场景清单内" />)

    expect(screen.getByText("指令未执行")).toBeInTheDocument()
    expect(useSceneStore.getState().animation.key).toBe("Idle")
    expect(useSceneStore.getState().executedToolCallIds).toEqual([])
  })

  it("Given 工具报错 When 渲染 Then 不执行", () => {
    render(<SceneControlCard toolCallId="call-1" result={waveResult} isError />)

    expect(useSceneStore.getState().executedToolCallIds).toEqual([])
  })

  it("Given 合法指令 When StrictMode 下重复渲染 Then 只执行一次", () => {
    const { rerender } = render(
      <StrictMode>
        <SceneControlCard toolCallId="call-1" result={waveResult} />
      </StrictMode>
    )
    const seq = useSceneStore.getState().animation.seq
    rerender(
      <StrictMode>
        <SceneControlCard toolCallId="call-1" result={JSON.parse(waveResult) as unknown} />
      </StrictMode>
    )

    expect(screen.getByText("已执行")).toBeInTheDocument()
    expect(useSceneStore.getState().animation).toEqual({ key: "Wave", seq })
    expect(useSceneStore.getState().executedToolCallIds).toEqual(["call-1"])
  })

  it("Given 结果稍后到达 When 重新渲染 Then 到达后执行", () => {
    const { rerender } = render(<SceneControlCard toolCallId="call-1" />)
    expect(useSceneStore.getState().executedToolCallIds).toEqual([])

    rerender(<SceneControlCard toolCallId="call-1" result={waveResult} />)

    expect(useSceneStore.getState().animation.key).toBe("Wave")
  })

  it("Given 场景未挂载 When 渲染 Then 只显示卡片，挂载后也不补执行", () => {
    useSceneStore.getState().unmount()
    const { rerender } = render(<SceneControlCard toolCallId="call-1" result={waveResult} />)
    expect(screen.getByText("场景未加载")).toBeInTheDocument()

    useSceneStore.getState().mount("robot")
    rerender(<SceneControlCard toolCallId="call-1" result={waveResult} />)

    expect(useSceneStore.getState().animation.key).toBe("Idle")
    expect(useSceneStore.getState().executedToolCallIds).toEqual([])
  })
})

describe("sceneControlToolkit", () => {
  it("注册 scene_control 为后端工具渲染器", () => {
    expect(sceneControlToolkit.scene_control?.type).toBe("backend")
    expect(typeof sceneControlToolkit.scene_control?.render).toBe("function")
  })
})
