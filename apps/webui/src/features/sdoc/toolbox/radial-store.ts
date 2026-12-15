/**
 * 环形工具菜单的界面状态：右击或长按容器（SenseContainer，画板也是容器）时记录位置、画板、上下文与打开方式，由工具箱模块渲染菜单。
 * 只存界面状态，不持久化。
 *
 * @example
 * const openRadial = useRadialMenuStore((s) => s.open)
 * openRadial({ x: e.clientX, y: e.clientY, boardId, contexts: ["kind:space", "doc"], mode: "sticky" })
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import type { MenuRequest } from "../sense-ui/core/provider"

/** 打开请求即容器发出的菜单请求（位置、上下文链、画板、文档、打开方式），定义在 sense-ui */
interface RadialMenuState {
  request: (MenuRequest & { openedAt: number }) | null
  open: (request: MenuRequest) => void
  close: () => void
}

export const useRadialMenuStore = create<RadialMenuState>()((set) => ({
  request: null,
  open: (request) => set({ request: { ...request, openedAt: Date.now() } }),
  close: () => set({ request: null })
}))
