/**
 * 应用结构文档的节点类型：应用结构是模板（template），由插槽与挂在插槽上的模块组成；
 * 模块是由组件组成的高级组件（widget），节点属性即 DSL 注入的属性。
 * 详见 docs/design/sdoc/cockpit.md「组件即文档」
 *
 * @author AaronZZH & Kiro
 */

/** 外壳插槽：顶栏、导航、导航二级面板同属导航区；panel 为主区域下方的底栏 */
export type SlotKey = "topbar" | "nav" | "navPanel" | "main" | "aside" | "panel" | "overlay"

/** 可拖动调整大小的区域 */
export type ResizableRegionKey = "navPanel" | "aside" | "panel"

/** 区域尺寸：px 或 %，如 288px、50% */
export interface RegionSize {
  defaultSize: string
  minSize: string
  maxSize: string
}

/** 挂在插槽上的模块节点 */
export interface ModuleNode {
  /** 节点 ID，在结构文档内唯一 */
  id: string
  /** 模块键，对应模块定义文档与注册的实现 */
  module: string
  /** DSL 注入的属性，按模块定义的属性 schema 解释 */
  props?: Record<string, unknown>
}

/** 应用结构文档 */
export interface AppStructureDoc {
  uid: string
  kind: "template"
  typeName: "应用结构"
  title: string
  slots: Partial<Record<SlotKey, ModuleNode[]>>
  /** 可调整区域的默认大小与范围；未写的区域用外壳默认值 */
  regions?: Partial<Record<ResizableRegionKey, RegionSize>>
}

/** 模块定义文档：由组件组成的高级组件 */
export interface ModuleDefDoc {
  uid: string
  kind: "widget"
  typeName: "模块"
  /** 模块键 */
  key: string
  title: string
  description: string
  /** 组成该模块的组件键 */
  widgets: string[]
  /** 属性说明：属性名 → 含义（属性 schema 接入前的占位） */
  props: Record<string, string>
}
