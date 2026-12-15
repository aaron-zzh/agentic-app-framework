/**
 * 内容语义类型：数据字段与组件属性都用它标注，供 AI 与规则判断「这份数据用这个组件展示是否合适」。
 * 数据侧：zod 字段经 semantic() 标注，生成 JSON Schema 时为 x-semantic；
 * 组件侧：组件定义的 semantics 列出组件能呈现的语义，属性 schema 的 x-semantic 写明该属性期望的语义。
 * 词表开放扩展，新增语义在这里登记。见 docs/design/sdoc/cockpit.md「语义标注与展示检查」。
 *
 * @author AaronZZH & Kiro
 */

/** 语义类型 → 中文名与说明 */
export const SEMANTIC_TYPES = {
  quantity: { label: "数量", description: "一个可计数或可度量的数值，如文档数、时长" },
  ratio: { label: "比例", description: "0～1 之间的比例，如完成率" },
  text: { label: "文本", description: "一段短文本，如名称、状态" },
  "choice-list": { label: "选项列表", description: "一组可选的项，每项有值与显示名" },
  "item-list": {
    label: "条目列表",
    description: "一组条目，每项有标题，可带副标题、说明、图标与引用的文档"
  },
  distribution: { label: "分布", description: "名称 → 数量的一组统计，如按类型计数" },
  series: { label: "序列", description: "按时间或顺序排列的一组数值，如每日时长" },
  action: { label: "操作", description: "一次可触发的操作" },
  group: { label: "分组", description: "把若干内容组织在一起" }
} as const

export type SemanticType = keyof typeof SEMANTIC_TYPES

/** JSON Schema 中的语义标注键 */
export const SEMANTIC_KEY = "x-semantic"

/** zod 字段的语义标注：.meta(semantic("quantity", "文档数")) */
export function semantic(type: SemanticType | SemanticType[], description: string) {
  return { [SEMANTIC_KEY]: type, description }
}

/** 读取 JSON Schema 节点上的语义标注，统一为数组 */
export function semanticsOf(schema: unknown): string[] {
  if (typeof schema !== "object" || schema === null) return []
  const value = (schema as Record<string, unknown>)[SEMANTIC_KEY]
  if (typeof value === "string") return [value]
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : []
}

export function semanticLabel(type: string): string {
  return type in SEMANTIC_TYPES ? SEMANTIC_TYPES[type as SemanticType].label : type
}
