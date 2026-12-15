/**
 * 语义组件注册表：组件声明能呈现的内容语义，渲染引擎按语义匹配组件，或按组件树节点的 widget 键直接取组件。
 * 组件定义是 widget 文档，渲染实现由代码注册（component）；只登记了语义、还没有实现的组件渲染占位。
 * 注册表由外壳经 SdocRuntimeProvider 提供，与模块注册表一致。@aaf/sense-ui 落地后迁入其 core/semantics，不保留两套。
 *
 * @example
 * const widgets = createWidgetRegistry([
 *   { key: "sense.hud", semantics: [], component: HudLayout }
 * ])
 *
 * @author AaronZZH & Kiro
 */

import type { ComponentType, ReactNode } from "react"

/**
 * 组件实现收到的输入：节点属性（已合并绑定的值）、子节点与具名槽位（均已渲染），
 * 以及发出动作的 emit。动作做什么由文档中的 on 决定，组件自己不知道。
 */
export interface WidgetComponentProps {
  props: Record<string, unknown>
  children?: ReactNode
  slots: Record<string, ReactNode>
  emit: (action: string, value?: unknown) => void
}

export interface WidgetRegistration {
  /** 渲染器键，与 widget 文档、组件树节点中记录的一致 */
  key: string
  /** 能呈现的内容语义，如 document、knowledge、space；只按键使用的组件为空 */
  semantics: string[]
  /** 渲染实现；未提供时渲染占位 */
  component?: ComponentType<WidgetComponentProps>
}

export type WidgetRegistry = ReadonlyMap<string, WidgetRegistration>

export function createWidgetRegistry(registrations: WidgetRegistration[]): WidgetRegistry {
  return new Map(registrations.map((registration) => [registration.key, registration]))
}

/** 按内容语义匹配第一个能呈现它的组件 */
export function matchWidget(
  registry: WidgetRegistry,
  semantic: string
): WidgetRegistration | undefined {
  for (const widget of registry.values()) {
    if (widget.semantics.includes(semantic)) return widget
  }
  return undefined
}

/** 读取数字属性，非数字时用默认值 */
export function numberProp(props: Record<string, unknown>, name: string, fallback: number): number {
  const value = props[name]
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

/** 读取字符串属性，非字符串时用默认值 */
export function stringProp(props: Record<string, unknown>, name: string, fallback = ""): string {
  const value = props[name]
  return typeof value === "string" ? value : fallback
}
