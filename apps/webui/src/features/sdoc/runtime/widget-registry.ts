/**
 * 语义组件注册表（占位）：组件声明能呈现的内容语义，渲染引擎按语义匹配组件。
 * 组件定义是 widget 文档，渲染实现由代码注册。@aaf/sense-ui 落地后迁入其 core/semantics，不保留两套。
 *
 * @author AaronZZH & Kiro
 */

export interface WidgetRegistration {
  /** 渲染器键，与 widget 文档中记录的一致 */
  key: string
  /** 能呈现的内容语义，如 document、knowledge、space */
  semantics: string[]
}

const widgets = new Map<string, WidgetRegistration>()

export function registerWidget(registration: WidgetRegistration): void {
  widgets.set(registration.key, registration)
}

/** 按内容语义匹配第一个能呈现它的组件 */
export function matchWidget(semantic: string): WidgetRegistration | undefined {
  for (const widget of widgets.values()) {
    if (widget.semantics.includes(semantic)) return widget
  }
  return undefined
}

// 内置占位组件：Sense-UI 接入前只登记语义，便于渲染引擎占位展示匹配结果
registerWidget({ key: "sense.paged-doc", semantics: ["document", "template"] })
registerWidget({ key: "sense.concept-map", semantics: ["knowledge"] })
registerWidget({ key: "sense.space3d", semantics: ["space"] })
