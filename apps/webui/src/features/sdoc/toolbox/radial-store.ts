/**
 * 环形工具菜单的界面状态：右击或长按画板时记录位置、画板、上下文与打开方式，由工具箱模块渲染菜单。
 * 只存界面状态，不持久化。
 *
 * @example
 * const openRadial = useRadialMenuStore((s) => s.open)
 * openRadial({ x: e.clientX, y: e.clientY, boardId, contexts: ["kind:space", "doc"], mode: "sticky" })
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"

/**
 * 打开方式：
 * - press：长按打开，指针仍按着，拖向某项后松开即选中，在中心松开则转为 sticky；
 * - sticky：右击或键盘打开，移动指针瞄准，再点击选中，点中心取消。
 */
export type RadialMenuMode = "press" | "sticky"

export interface RadialMenuRequest {
  /** 菜单中心（视口坐标） */
  x: number
  y: number
  /** 右击的画板，指令投递到该画板 */
  boardId: string
  /** 上下文键，按优先级排列，取第一个在结构文档中配置了工具的键，如 kind:space、doc、empty */
  contexts: string[]
  mode: RadialMenuMode
}

interface RadialMenuState {
  request: (RadialMenuRequest & { openedAt: number }) | null
  open: (request: RadialMenuRequest) => void
  close: () => void
}

export const useRadialMenuStore = create<RadialMenuState>()((set) => ({
  request: null,
  open: (request) => set({ request: { ...request, openedAt: Date.now() } }),
  close: () => set({ request: null })
}))
