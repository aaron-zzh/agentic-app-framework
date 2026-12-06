/**
 * 场景 store 与指令复核单元测试（AAF-130 #13011）
 * @author AaronZZH & Kiro
 */

import { beforeEach, describe, expect, it } from "vitest"
import { parseSceneCommand, type SceneCommand } from "./scene-command"
import { IDLE_ANIMATION, useSceneStore } from "./scene-store"

const wave: SceneCommand = {
  type: "scene_control",
  sceneId: "robot",
  action: "PLAY_ANIMATION",
  animation: "Wave"
}

beforeEach(() => {
  useSceneStore.setState({ executedToolCallIds: [] })
  useSceneStore.getState().unmount()
})

describe("parseSceneCommand 复核", () => {
  it("Given JSON 字符串结果 When 解析 Then 返回指令", () => {
    expect(parseSceneCommand(JSON.stringify(wave))).toEqual(wave)
  })

  it("Given 对象结果 When 解析 Then 返回指令", () => {
    const highlight = {
      type: "scene_control",
      sceneId: "robot",
      action: "HIGHLIGHT",
      targets: ["Hand.L"]
    }
    expect(parseSceneCommand(highlight)).toEqual(highlight)
  })

  it.each([
    ["非 JSON 文本", "部件 Tail 不在场景清单内"],
    ["未知动作", { type: "scene_control", sceneId: "robot", action: "EXPLODE" }],
    ["缺少动作参数", { type: "scene_control", sceneId: "robot", action: "PLAY_ANIMATION" }],
    ["空目标", { type: "scene_control", sceneId: "robot", action: "HIGHLIGHT", targets: [] }],
    ["类型不符", { type: "render_ui_block", sceneId: "robot", action: "RESET" }],
    [
      "visible 非布尔",
      {
        type: "scene_control",
        sceneId: "robot",
        action: "SET_VISIBLE",
        targets: ["Head"],
        visible: "false"
      }
    ]
  ])("Given %s When 解析 Then 返回 null", (_label, result) => {
    expect(parseSceneCommand(result)).toBeNull()
  })
})

describe("useSceneStore 指令执行", () => {
  it("Given 场景未挂载 When 执行指令 Then 不执行也不记录", () => {
    expect(useSceneStore.getState().applyCommand("call-1", wave)).toBe("not-mounted")
    expect(useSceneStore.getState().animation.key).toBe(IDLE_ANIMATION)
    expect(useSceneStore.getState().executedToolCallIds).toEqual([])
  })

  it("Given 挂载的是其他场景 When 执行指令 Then 不执行", () => {
    useSceneStore.getState().mount("car")

    expect(useSceneStore.getState().applyCommand("call-1", wave)).toBe("not-mounted")
  })

  it("Given 同一 toolCallId When 执行两次 Then 只执行一次", () => {
    useSceneStore.getState().mount("robot")

    expect(useSceneStore.getState().applyCommand("call-1", wave)).toBe("applied")
    const seq = useSceneStore.getState().animation.seq
    expect(useSceneStore.getState().applyCommand("call-1", wave)).toBe("duplicate")
    expect(useSceneStore.getState().animation).toEqual({ key: "Wave", seq })
  })

  it("Given 各类动作 When 执行 Then 更新对应 UI 状态", () => {
    const store = useSceneStore.getState
    store().mount("robot")
    const base = { type: "scene_control", sceneId: "robot" } as const

    store().applyCommand("a", { ...base, action: "SET_EXPRESSION", expression: "Sad" })
    store().applyCommand("b", {
      ...base,
      action: "HIGHLIGHT",
      targets: ["Hand.L", "Hand.L", "Arm.L"]
    })
    store().applyCommand("c", { ...base, action: "FOCUS", targets: ["Head"] })
    store().applyCommand("d", {
      ...base,
      action: "SET_VISIBLE",
      targets: ["Torso"],
      visible: false
    })
    store().applyCommand("e", {
      ...base,
      action: "SET_MATERIAL",
      targets: ["Head"],
      material: "Grey"
    })

    expect(store().expression).toBe("Sad")
    expect(store().highlighted).toEqual(["Hand.L", "Arm.L"])
    expect(store().cameraTarget.targets).toEqual(["Head"])
    expect(store().hidden).toEqual(["Torso"])
    expect(store().materialOverrides).toEqual({ Head: "Grey" })

    store().applyCommand("f", { ...base, action: "SET_VISIBLE", targets: ["Torso"], visible: true })
    expect(store().hidden).toEqual([])

    store().applyCommand("g", { ...base, action: "RESET" })
    expect(store().expression).toBeNull()
    expect(store().highlighted).toEqual([])
    expect(store().materialOverrides).toEqual({})
    expect(store().cameraTarget.targets).toEqual([])
    expect(store().animation.key).toBe(IDLE_ANIMATION)
    expect(store().executedToolCallIds).toEqual(["a", "b", "c", "d", "e", "f", "g"])
  })

  it("Given 非循环动画播放中 When 结束 Then 回到待机；其他动画结束不影响当前动画", () => {
    const store = useSceneStore.getState
    store().mount("robot")
    store().playAnimation("Wave")

    store().finishAnimation("Punch")
    expect(store().animation.key).toBe("Wave")

    store().finishAnimation("Wave")
    expect(store().animation.key).toBe(IDLE_ANIMATION)
  })

  it("Given 同名动画 When 再次播放 Then 序号递增以触发重播", () => {
    const store = useSceneStore.getState
    store().playAnimation("Wave")
    const first = store().animation.seq
    store().playAnimation("Wave")

    expect(store().animation.seq).toBeGreaterThan(first)
  })

  it("Given 已执行过指令 When 重新挂载 Then 画布状态回到初始且不清空已执行记录", () => {
    const store = useSceneStore.getState
    store().mount("robot")
    store().applyCommand("call-1", wave)
    store().selectPart("Head")

    store().unmount()
    store().mount("robot")

    expect(store().animation.key).toBe(IDLE_ANIMATION)
    expect(store().selected).toBeNull()
    expect(store().executedToolCallIds).toEqual(["call-1"])
  })
})
