/**
 * 解读内容的只读展示（AAF-145 #14506）：摘要、要点，可选术语与解释。属性区「AI 解读」与大纲视图的附录块共用。
 * collapsible（属性区用，12-20 修订三）：默认收起，摘要至多两行，要点与术语不显示；点「展开」显示全部，「收起」复原。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean } from "@aaf/hooks"
import { ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { PageInsight } from "../sense-ui/core/model/content.schema"

/** 摘要超过此字数时收起后可能被截断，需要「展开」（两行约 40～60 字，按属性区宽度保守取） */
const SUMMARY_CLAMP_CHARS = 40

export function InsightBody({
  insight,
  showTerms = true,
  collapsible = false,
  className
}: {
  insight: PageInsight
  /** 是否显示术语（大纲视图只显示摘要与要点） */
  showTerms?: boolean
  /** 默认收起：摘要两行，要点与术语点「展开」后显示 */
  collapsible?: boolean
  className?: string
}) {
  const expanded = useBoolean(false)
  const terms = showTerms ? insight.terms : []
  const hasMore =
    insight.points.length > 0 || terms.length > 0 || insight.summary.length > SUMMARY_CLAMP_CHARS
  const collapsed = collapsible && !expanded.value

  return (
    <div className={cn("space-y-2 text-sm", className)}>
      {insight.summary && (
        <p className={cn("leading-relaxed", collapsed && "line-clamp-2")}>{insight.summary}</p>
      )}
      {!collapsed && insight.points.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4">
          {insight.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      )}
      {!collapsed && terms.length > 0 && (
        <dl className="space-y-1.5">
          {terms.map((item) => (
            <div key={item.term}>
              <dt className="font-medium">{item.term}</dt>
              {item.explain && <dd className="text-muted-foreground text-xs">{item.explain}</dd>}
            </div>
          ))}
        </dl>
      )}
      {collapsible && hasMore && (
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-xs"
          aria-expanded={expanded.value}
          onClick={expanded.onToggle}
        >
          {expanded.value ? (
            <>
              收起
              <ChevronUp className="size-3.5" />
            </>
          ) : (
            <>
              展开
              {insight.points.length + terms.length > 0 &&
                `（${insight.points.length} 个要点${terms.length > 0 ? `、${terms.length} 个术语` : ""}）`}
              <ChevronDown className="size-3.5" />
            </>
          )}
        </Button>
      )}
    </div>
  )
}
