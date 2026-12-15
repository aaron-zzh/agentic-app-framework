/**
 * 展示检查（规则版）：逐个检查组件树中绑定了数据的属性，判断「这份数据用这个组件展示是否合适」。
 * - 数据的语义：/source 取数据源 schema 中字段的 x-semantic；/content 取文档类型内容 schema 的 x-semantic（未标注则未知）；
 * - 属性期望的语义：组件定义 props schema 中该属性的 x-semantic，未标注时用组件定义的 semantics；
 * - 二者有交集为合适，否则给出能呈现该语义的组件作为建议；属性写了 x-fit 时再检查数据条数。
 * 只检查外层组件树，不进入 DSL 组件内部（内部只读 /props）。以后由助理在此基础上补充评审与生成组件。
 * 见 docs/design/sdoc/cockpit.md「语义标注与展示检查」。
 *
 * @author AaronZZH & Kiro
 */

import { semanticsOf } from "../sense-ui/core/semantics"
import type { JsonSchema } from "../sense-ui/core/schema"
import { isPathBinding, type WidgetDefContent, type WidgetNode } from "./structure"

export type DisplayCheckLevel = "ok" | "warn" | "unknown"

export interface DisplayCheckItem {
  node: string
  widget: string
  prop: string
  path: string
  /** 数据的语义，未标注为空 */
  dataSemantics: string[]
  /** 属性期望的语义 */
  expected: string[]
  level: DisplayCheckLevel
  message: string
  /** 能呈现该数据语义的组件键 */
  suggestions: string[]
}

export interface DisplayCheckInput {
  widgetDefs: ReadonlyMap<string, WidgetDefContent>
  /** 数据源键 → 结果的 JSON Schema */
  sourceSchemas: ReadonlyMap<string, JsonSchema>
  /** 文档类型的内容层 JSON Schema */
  contentSchema?: JsonSchema
  /** 文档内容层，用于检查条数 */
  content?: unknown
}

function segmentsOf(path: string): string[] {
  return path.startsWith("/") ? path.slice(1).split("/").filter(Boolean) : []
}

/** 沿 properties 逐层取子 schema */
function schemaAt(schema: JsonSchema | undefined, fields: string[]): unknown {
  let current: unknown = schema
  for (const field of fields) {
    const properties = (current as { properties?: Record<string, unknown> } | undefined)?.properties
    current = properties?.[field]
    if (current === undefined) return undefined
  }
  return current
}

function valueAt(value: unknown, fields: string[]): unknown {
  let current = value
  for (const field of fields) {
    current =
      typeof current === "object" && current !== null
        ? (current as Record<string, unknown>)[field]
        : undefined
  }
  return current
}

/** 组件定义中某个属性的 schema */
function propSchema(def: WidgetDefContent | undefined, prop: string): unknown {
  return (def?.props as { properties?: Record<string, unknown> } | undefined)?.properties?.[prop]
}

function fitOf(schema: unknown): { minItems?: number; maxItems?: number } | undefined {
  const fit = (schema as Record<string, unknown> | undefined)?.["x-fit"]
  if (typeof fit !== "object" || fit === null) return undefined
  return fit as { minItems?: number; maxItems?: number }
}

function suggest(defs: ReadonlyMap<string, WidgetDefContent>, semantics: string[]): string[] {
  return [...defs.values()]
    .filter((def) => def.semantics.some((item) => semantics.includes(item)))
    .map((def) => def.key)
}

function checkNode(node: WidgetNode, input: DisplayCheckInput, items: DisplayCheckItem[]): void {
  const def = input.widgetDefs.get(node.widget)
  for (const [prop, value] of Object.entries(node.props ?? {})) {
    if (!isPathBinding(value)) continue
    const path = value["@path"]
    const [root, ...rest] = segmentsOf(path)
    if (root === "state") continue

    let dataSchema: unknown
    let dataValue: unknown
    if (root === "source") {
      const [key, ...fields] = rest
      dataSchema = schemaAt(input.sourceSchemas.get(key ?? ""), fields)
    } else if (root === "content") {
      dataSchema = schemaAt(input.contentSchema, rest)
      dataValue = valueAt(input.content, rest)
    }
    const dataSemantics = semanticsOf(dataSchema)
    const target = propSchema(def, prop)
    const expected = semanticsOf(target).length > 0 ? semanticsOf(target) : (def?.semantics ?? [])
    const base = {
      node: node.id ?? node.widget,
      widget: node.widget,
      prop,
      path,
      dataSemantics,
      expected
    }

    // 条数检查：属性写了 x-fit，且能拿到数据本身
    const fit = fitOf(target)
    const count = Array.isArray(dataValue) ? dataValue.length : undefined
    const fitMessage =
      fit && count !== undefined
        ? count < (fit.minItems ?? 0)
          ? `只有 ${count} 项，少于建议的 ${fit.minItems} 项`
          : count > (fit.maxItems ?? Number.POSITIVE_INFINITY)
            ? `有 ${count} 项，多于建议的 ${fit.maxItems} 项`
            : ""
        : ""

    if (dataSemantics.length === 0 || expected.length === 0) {
      items.push({
        ...base,
        level: fitMessage ? "warn" : "unknown",
        message:
          fitMessage || (dataSemantics.length === 0 ? "数据未标注语义" : "组件属性未标注语义"),
        suggestions: []
      })
      continue
    }
    const matched = dataSemantics.some((item) => expected.includes(item))
    items.push({
      ...base,
      level: matched && !fitMessage ? "ok" : "warn",
      message: matched ? fitMessage || "合适" : "数据语义与组件不匹配",
      suggestions: matched ? [] : suggest(input.widgetDefs, dataSemantics)
    })
  }
  for (const child of node.children ?? []) checkNode(child, input, items)
  for (const nodes of Object.values(node.slots ?? {})) {
    for (const child of nodes) checkNode(child, input, items)
  }
}

export function checkDisplay(tree: WidgetNode, input: DisplayCheckInput): DisplayCheckItem[] {
  const items: DisplayCheckItem[] = []
  checkNode(tree, input, items)
  return items
}
