/**
 * 大纲视图（视图定义 v-outline）：自动投影，按内容单元树列出章节与页；演示中每页显示讲稿与配音状态，
 * 有 AI 解读（AAF-145 #14506）时在页下以弱化的「AI 解读」块显示摘要与要点。
 * 不存布局；不是单元树形状的文档显示占位，等 DocSurface 提供通用大纲。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Sparkles } from "lucide-react"
import { ScrollArea } from "@/components/ui/scroll-area"
import { InsightBody } from "../insight/InsightBody"
import { findPageInsight, isInsightEmpty } from "../insight/insight"
import type { ViewRenderProps } from "../runtime/view-registry"
import {
  type ContentLayer,
  contentLayerSchema,
  narrationDataSchema,
  sectionDataSchema,
  unitData
} from "../sense-ui/core/model/content.schema"

function Section({ content, id, depth }: { content: ContentLayer; id: string; depth: number }) {
  const unit = content.units[id]
  if (!unit || unit.semantic !== "section") return null
  const title = unitData(content, id, sectionDataSchema)?.title
  const children = unit.children ?? []
  const narration = children
    .map((child) => unitData(content, child, narrationDataSchema))
    .find((data) => data !== null)
  // AI 解读是页的附录（annotation 子单元），不是页上内容，单独以弱化块显示
  const insight = findPageInsight(content, id)
  return (
    <li className="space-y-1">
      <div className="flex items-baseline gap-2" style={{ paddingLeft: depth * 16 }}>
        <span className={depth === 0 ? "font-semibold" : "font-medium text-sm"}>
          {title ?? "（无标题）"}
        </span>
        {narration && (
          <span className="text-muted-foreground text-xs">
            {narration.timing === "audio" ? "已配音" : narration.transcript ? "有讲稿" : "无讲稿"}
          </span>
        )}
      </div>
      {narration?.transcript && (
        <p
          className="line-clamp-2 text-muted-foreground text-sm"
          style={{ paddingLeft: depth * 16 }}
        >
          {narration.transcript}
        </p>
      )}
      {insight && !isInsightEmpty(insight.insight) && (
        <aside
          aria-label="AI 解读"
          className="rounded-md bg-muted/50 px-3 py-2 text-muted-foreground"
          style={{ marginLeft: depth * 16 }}
        >
          <span className="mb-1 flex items-center gap-1 font-medium text-xs">
            <Sparkles className="size-3" aria-hidden="true" />
            AI 解读
          </span>
          <InsightBody insight={insight.insight} showTerms={false} className="text-xs" />
        </aside>
      )}
      {children.some((child) => content.units[child]?.semantic === "section") && (
        <ul className="space-y-2">
          {children.map((child) => (
            <Section key={child} content={content} id={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

export function PresentationOutlineView({ doc }: ViewRenderProps) {
  const parsed = contentLayerSchema.safeParse(doc.content)
  if (!parsed.success) {
    return (
      <p className="p-4 text-muted-foreground text-sm">
        大纲视图目前用于由内容单元组成的文档，如演示
      </p>
    )
  }
  return (
    <ScrollArea className="h-full">
      <ul className="space-y-2 p-4">
        <Section content={parsed.data} id={parsed.data.root} depth={0} />
      </ul>
    </ScrollArea>
  )
}
