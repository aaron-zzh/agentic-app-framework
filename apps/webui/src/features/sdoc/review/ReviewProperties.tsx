/**
 * 属性区的分派（AAF-144 #14418，AAF-145 #14504 扩展）：焦点文档是演示且焦点画板处于编辑模式时由 CockpitProperties 渲染
 * （浏览模式改为 PlaybackProperties，12-20 修订）。
 * 按编辑会话的选中对象（审核与剪辑页签共用）：
 * - 选中句（不在「审核」页签时；审核页签下会收为所在页）→ 本句面板（CuePanel）；
 * - 选中页 → 本页审核（PageReviewPanel）与「AI 解读」（PageInsightSection，可改写与删除，#14506）；当前页签为「剪辑」时其后加「时长」（PageTimingSection）与「制作」（PageMediaSection）；
 * - 未选中 → 课程设定（可为空，保存即写 data.course；剪辑数据可用时头部有全片摘要）与大纲（没有时「生成大纲」）（Accordion，默认都展开）；
 * 底部折叠「文档属性」（默认收起，内容由调用方传入原文档属性）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown } from "lucide-react"
import { type ReactNode, useCallback, useState } from "react"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger
} from "@/components/ui/accordion"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { CuePanel } from "../editing/CuePanel"
import { useEditingSessionStore } from "../editing/editing-session-store"
import { PageMediaSection } from "../editing/PageMediaSection"
import { PageTimingSection } from "../editing/PageTimingSection"
import { useCutEdits } from "../editing/use-cut-edits"
import { useFocusedCut } from "../editing/use-focused-cut"
import { useMediaActions } from "../editing/use-media-actions"
import { useMonitorTab } from "../editing/use-monitor-tab"
import { PageInsightSection } from "../insight/PageInsightSection"
import { pageTargetSeconds } from "../presentation/review"
import { timelineSummary } from "../presentation/timeline-adapter"
import { formatTick } from "../sense-ui/core/timeline/format"
import { CourseSettingsForm } from "./CourseSettingsForm"
import { OutlineEditor } from "./OutlineEditor"
import { PageReviewPanel } from "./PageReviewPanel"
import { outlineStateOf } from "./review-rows"
import { useReviewActions } from "./use-review-actions"
import type { FocusedReview } from "./use-review-rows"

export function ReviewProperties({
  data,
  docProperties
}: {
  data: FocusedReview
  docProperties: ReactNode
}) {
  const uid = data.doc.uid
  const selection = useEditingSessionStore((s) => s.selection[uid] ?? null)
  const select = useEditingSessionStore((s) => s.select)
  const actions = useReviewActions(data.review)
  const cut = useFocusedCut(data)
  const { tab } = useMonitorTab(data, cut)
  const edits = useCutEdits(cut)
  const media = useMediaActions(data)
  const [outlineFocus, setOutlineFocus] = useState<number | null>(null)
  const clearOutlineFocus = useCallback(() => setOutlineFocus(null), [])
  const pageIndex =
    selection === null ? null : selection.kind === "page" ? selection.index : selection.page
  const row = pageIndex === null ? undefined : data.rows.find((item) => item.index === pageIndex)
  const outlineState = outlineStateOf(data.review.outline, data.jobs, uid)
  const cueId = selection?.kind === "cue" && tab !== "review" ? selection.cueId : null
  const summary = cut ? timelineSummary(data.review.content, cut.timeline) : null

  return (
    <>
      {row && cut && cueId !== null ? (
        <CuePanel cut={cut} row={row} cueId={cueId} edits={edits} media={media} />
      ) : row ? (
        <>
          <PageReviewPanel
            data={data}
            row={row}
            actions={actions}
            onEditOutline={(index) => {
              select(uid, null)
              setOutlineFocus(index)
            }}
          />
          <div className="border-t">
            <PageInsightSection data={data} pageIndex={row.index} editable />
          </div>
          {cut && tab === "cut" && (
            <>
              <PageTimingSection cut={cut} row={row} edits={edits} />
              <PageMediaSection cut={cut} row={row} media={media} />
            </>
          )}
        </>
      ) : (
        <Accordion multiple defaultValue={["course", "outline"]} className="px-4">
          <AccordionItem value="course">
            <AccordionTrigger>课程设定</AccordionTrigger>
            <AccordionContent>
              {summary && (
                <p className="mb-3 text-muted-foreground text-xs tabular-nums">
                  共 {summary.pages} 页 · {formatTick(summary.durationMs, 1000)} · 已配音{" "}
                  {summary.voiced} 页
                </p>
              )}
              <CourseSettingsForm
                docUid={uid}
                course={data.review.course}
                saving={actions.saving}
                onSave={actions.saveCourse}
              />
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="outline">
            <AccordionTrigger>大纲</AccordionTrigger>
            <AccordionContent>
              <OutlineEditor
                docUid={uid}
                outline={data.review.outline}
                outlineState={outlineState}
                rows={data.rows}
                defaultSeconds={pageTargetSeconds(null, data.review.course)}
                focusPage={outlineFocus}
                onFocusHandled={clearOutlineFocus}
                onSelectPage={(index) => select(uid, { kind: "page", index })}
                onSave={actions.saveOutline}
                onGenerate={actions.generateOutline}
                submitting={actions.submitting}
              />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}
      <Collapsible className="border-t">
        <CollapsibleTrigger className="group flex w-full items-center justify-between px-4 py-2.5 font-medium text-sm">
          文档属性
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[panel-open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>{docProperties}</CollapsibleContent>
      </Collapsible>
    </>
  )
}
