/**
 * 语义组件的宿主注入：组件需要、但属于宿主的能力由宿主经 SenseUiProvider 提供，组件不直接依赖宿主代码。
 * - report：组件属性不合法等诊断信息，交给宿主的调试面板；
 * - icon：按名称取图标组件（文档中以 lucide 名称记录图标）；
 * - asset：素材地址解析（如 CDN），组件内引用的本地素材经它转换；
 * - loadAsset：按素材引用（AssetRef）异步取地址，如分页播放器的 PDF、图片与配音；
 * - openMenu：容器被右击或长按时打开上下文菜单（如数字座舱的环形工具菜单）。
 * 不提供时用默认实现：不记录、通用方块图标、原样返回地址、不打开菜单。
 *
 * @example
 * <SenseUiProvider value={{ report, icon: getSdocIcon, asset: $url.cdn, openMenu }}>…</SenseUiProvider>
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Square } from "lucide-react"
import { type ComponentType, createContext, type ReactNode, useContext } from "react"

/**
 * 菜单的打开方式：
 * - press：长按打开，指针仍按着，拖向某项后松开即选中；
 * - sticky：右击或键盘打开，移动指针瞄准，再点击选中。
 */
export type MenuMode = "press" | "sticky"

/** 容器请求打开上下文菜单 */
export interface MenuRequest {
  /** 菜单中心（视口坐标） */
  x: number
  y: number
  /** 上下文键，从内到外排列，如 kind:space、doc、board、region:nav */
  contexts: string[]
  /** 所在画板 */
  boardId?: string
  /** 对应的文档 */
  docUid?: string
  mode: MenuMode
}

export interface IconProps {
  className?: string
  strokeWidth?: number
}

export interface SenseUiHost {
  report: (source: string, message: string, detail?: unknown) => void
  icon: (name: string) => ComponentType<IconProps>
  asset: (path: string) => string
  /** 按素材引用取可直接显示的地址（平台文件、本地素材需异步读取）；取不到时为 null */
  loadAsset: (ref: { source: string; id: string }) => Promise<string | null>
  openMenu: (request: MenuRequest) => void
}

const DEFAULT_HOST: SenseUiHost = {
  report: () => {},
  icon: () => Square,
  asset: (path) => path,
  loadAsset: async (ref) => (ref.source === "static" ? ref.id : null),
  openMenu: () => {}
}

const SenseUiContext = createContext<SenseUiHost>(DEFAULT_HOST)

export function SenseUiProvider({
  value,
  children
}: {
  value: Partial<SenseUiHost>
  children: ReactNode
}) {
  return (
    <SenseUiContext.Provider value={{ ...DEFAULT_HOST, ...value }}>
      {children}
    </SenseUiContext.Provider>
  )
}

export function useSenseUi(): SenseUiHost {
  return useContext(SenseUiContext)
}
