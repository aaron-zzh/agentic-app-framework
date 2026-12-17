/**
 * 展示检查面板：焦点文档当前视图是组件视图时，在属性区列出每个绑定了数据的属性是否合适（规则版，见 runtime/display-check）。
 * 不合适时给出能呈现该数据语义的组件。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo } from "react"
import { Badge } from "@/components/ui/badge"
import type { SdocDocSummary } from "../data/fixtures"
import { useSdocWidgetDefs } from "../data/queries"
import { checkDisplay, type DisplayCheckLevel } from "../runtime/display-check"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { isPropsSchema, isWidgetNode } from "../runtime/structure"
import type { JsonSchema } from "../sense-ui/core/schema"
import { contentSchema } from "../sense-ui/core/schema"
import { semanticLabel } from "../sense-ui/core/semantics"

type BadgeVariant = "secondary" | "destructive" | "outline"

const LEVEL_STYLES: Record<DisplayCheckLevel, { label: string; variant: BadgeVariant }> = {
  ok: { label: "合适", variant: "secondary" },
  warn: { label: "注意", variant: "destructive" },
  unknown: { label: "未知", variant: "outline" }
}

export function DisplayCheckPanel({ doc }: { doc: SdocDocSummary }) {
  const { sources } = useSdocRuntime()
  const { data: widgetDefs } = useSdocWidgetDefs()
  const tree = doc.layouts?.widgets
  const sourceSchemas = useMemo(
    () =>
      new Map<string, JsonSchema>(
        [...sources.values()].map((source) => [source.key, contentSchema(source.schema)])
      ),
    [sources]
  )
  if (!isWidgetNode(tree) || !widgetDefs) return null

  // 内容层 schema 取后端返回的业务类型（已沿继承链合并）
  const typeContentSchema = doc.type?.contentSchema
  const items = checkDisplay(tree, {
    widgetDefs,
    sourceSchemas,
    contentSchema: isPropsSchema(typeContentSchema) ? typeContentSchema : undefined,
    content: doc.content
  })
  if (items.length === 0) return null

  return (
    <section className="border-b p-4">
      <h2 className="mb-2 font-medium text-sm">展示检查</h2>
      <ul className="space-y-2">
        {items.map((item) => {
          const style = LEVEL_STYLES[item.level]
          return (
            <li key={`${item.node}:${item.prop}`} className="space-y-0.5 text-xs">
              <div className="flex items-center gap-2">
                <Badge variant={style.variant}>{style.label}</Badge>
                <code className="truncate">
                  {item.widget}.{item.prop}
                </code>
              </div>
              <p className="text-muted-foreground">
                {item.path}
                {item.dataSemantics.length > 0 &&
                  ` · 数据：${item.dataSemantics.map(semanticLabel).join("、")}`}
                {` · ${item.message}`}
              </p>
              {item.suggestions.length > 0 && (
                <p className="text-muted-foreground">建议换用：{item.suggestions.join("、")}</p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
