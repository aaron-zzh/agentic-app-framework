/**
 * 3D 场景 UI 状态 store（AAF-130 #13011）。
 *
 * 只存客户端 UI 状态：当前动画、表情、高亮/选中部件、相机目标、隐藏部件、材质覆盖与已执行的 toolCallId。
 * 场景清单属于服务端数据，由 TanStack Query 管理，不进入本 store。
 * 动画与相机目标带递增序号，同一指令重复下发（如再挥一次手）也能触发画布响应。
 *
 * @example
 * const highlighted = useSceneStore((s) => s.highlighted)
 * useSceneStore.getState().applyCommand(toolCallId, command)
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import type { SceneCommand } from "./scene-command"

/** 初始与非循环动画结束后回到的动画。 */
export const IDLE_ANIMATION = "Idle"

/** applyCommand 的执行结果：已执行、重复调用、场景未挂载或不是当前资产。 */
export type ApplyCommandResult = "applied" | "duplicate" | "not-mounted"

export interface SceneAnimationState {
  key: string
  /** 递增序号：同名动画再次播放时用于触发重播 */
  seq: number
}

export interface SceneCameraTarget {
  /** 聚焦的部件 key；空数组表示回到初始视角 */
  targets: string[]
  seq: number
}

interface SceneViewState {
  animation: SceneAnimationState
  expression: string | null
  highlighted: string[]
  selected: string | null
  cameraTarget: SceneCameraTarget
  hidden: string[]
  /** 部件 key → 材质 key */
  materialOverrides: Record<string, string>
}

interface SceneState extends SceneViewState {
  /** 当前挂载画布的资产 stable_id；未挂载时为 null，指令不执行 */
  mountedAssetId: string | null
  executedToolCallIds: string[]
  mount: (assetId: string) => void
  unmount: () => void
  playAnimation: (key: string) => void
  /** 非循环动画播放结束：回到待机动画 */
  finishAnimation: (key: string) => void
  setExpression: (key: string | null) => void
  highlight: (targets: string[]) => void
  selectPart: (key: string | null) => void
  focus: (targets: string[]) => void
  setVisible: (targets: string[], visible: boolean) => void
  setMaterial: (targets: string[], material: string) => void
  reset: () => void
  /** 按 toolCallId 去重执行一条已复核的指令 */
  applyCommand: (toolCallId: string, command: SceneCommand) => ApplyCommandResult
}

function initialView(seq: number): SceneViewState {
  return {
    animation: { key: IDLE_ANIMATION, seq },
    expression: null,
    highlighted: [],
    selected: null,
    cameraTarget: { targets: [], seq },
    hidden: [],
    materialOverrides: {}
  }
}

/** 全局递增序号，保证 reset 后的动画与相机目标仍能触发画布响应。 */
let seqCounter = 0
const nextSeq = () => {
  seqCounter += 1
  return seqCounter
}

export const useSceneStore = create<SceneState>((set, get) => ({
  ...initialView(0),
  mountedAssetId: null,
  executedToolCallIds: [],

  // 挂载即回到初始状态：刷新、重新进入页面或切换资产都不重放历史指令
  mount: (assetId) => set({ ...initialView(nextSeq()), mountedAssetId: assetId }),
  unmount: () => set({ ...initialView(nextSeq()), mountedAssetId: null }),

  playAnimation: (key) => set({ animation: { key, seq: nextSeq() } }),
  finishAnimation: (key) => {
    if (get().animation.key !== key) return
    set({ animation: { key: IDLE_ANIMATION, seq: nextSeq() } })
  },
  setExpression: (key) => set({ expression: key }),
  highlight: (targets) => set({ highlighted: [...new Set(targets)] }),
  // 用户手动点选（点部件或点空白处）即接管画面：清除指令高亮，只保留当前选中
  selectPart: (key) => set({ selected: key, highlighted: [] }),
  focus: (targets) => set({ cameraTarget: { targets: [...new Set(targets)], seq: nextSeq() } }),
  setVisible: (targets, visible) =>
    set((s) => {
      const hidden = new Set(s.hidden)
      for (const target of targets) {
        if (visible) hidden.delete(target)
        else hidden.add(target)
      }
      return { hidden: [...hidden] }
    }),
  setMaterial: (targets, material) =>
    set((s) => {
      const materialOverrides = { ...s.materialOverrides }
      for (const target of targets) materialOverrides[target] = material
      return { materialOverrides }
    }),
  reset: () => set(initialView(nextSeq())),

  applyCommand: (toolCallId, command) => {
    const state = get()
    if (state.executedToolCallIds.includes(toolCallId)) return "duplicate"
    if (state.mountedAssetId !== command.assetId) return "not-mounted"
    set({ executedToolCallIds: [...state.executedToolCallIds, toolCallId] })
    switch (command.action) {
      case "PLAY_ANIMATION":
        state.playAnimation(command.animation)
        break
      case "SET_EXPRESSION":
        state.setExpression(command.expression)
        break
      case "HIGHLIGHT":
        state.highlight(command.targets)
        break
      case "FOCUS":
        state.focus(command.targets)
        break
      case "SET_VISIBLE":
        state.setVisible(command.targets, command.visible)
        break
      case "SET_MATERIAL":
        state.setMaterial(command.targets, command.material)
        break
      case "RESET":
        state.reset()
        break
    }
    return "applied"
  }
}))
