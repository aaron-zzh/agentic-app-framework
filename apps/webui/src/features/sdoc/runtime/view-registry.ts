/**
 * 视图种类注册表：视图种类 → 渲染器。画板按当前视图种类选渲染器，不按内容形状猜。
 * 两类视图（见领域模型「呈现 · 视图」）：
 * - auto 自动投影视图：不存布局，由内容直接算出，如目录列表、导航预览、源码；
 * - arranged 编排视图：布局存在文档的视图层 layouts[视图键]，如仪表盘的 widgets（组件树）。
 * 视图种类还可以提供列表渲染器（listRenderer）：文档中标了 view 的列表块由它呈现，如 card-flip。
 * 同一个视图种类既能作为整个画板的视图（展示文档中的列表条目），也能作为单个列表块的呈现方式。
 * 只登记了名称、还没有渲染器的视图（分页、大纲、三维等）显示占位。由外壳经 SdocRuntimeProvider 提供。
 *
 * @author AaronZZH & Kiro
 */

import type { ComponentType } from "react"
import type { SdocDocSummary } from "../data/fixtures"
import type { SdocCommand } from "./command-bus"
import type { ListItem } from "../sense-ui/core/list-item"

export type ViewKindClass = "auto" | "arranged"

/** 列表渲染器收到的输入：列表块或文档中的条目，点击条目时打开它引用的文档 */
export interface ListRendererProps {
  items: ListItem[]
  onOpen: (ref: string) => void
}

/** 视图渲染器收到的输入 */
export interface ViewRenderProps {
  doc: SdocDocSummary
  /** 编排视图的布局（doc.layouts[视图键]），自动投影视图为 undefined */
  layout: unknown
  mode: "browse" | "edit"
  /** 最近投递到本画板的指令 */
  lastCommand?: SdocCommand | null
}

export interface ViewRegistration {
  key: string
  /** 视图切换中显示的名称 */
  label: string
  /** 视图切换中显示的图标（lucide 名称，见 runtime/icons.ts） */
  icon: string
  kind: ViewKindClass
  description: string
  /** 渲染器；未提供时显示占位 */
  component?: ComponentType<ViewRenderProps>
  /** 列表渲染器：标了本视图种类的列表块用它呈现 */
  listRenderer?: ComponentType<ListRendererProps>
}

export type ViewRegistry = ReadonlyMap<string, ViewRegistration>

export function createViewRegistry(registrations: ViewRegistration[]): ViewRegistry {
  return new Map(registrations.map((registration) => [registration.key, registration]))
}
