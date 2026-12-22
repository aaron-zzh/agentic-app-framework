/**
 * 属性区「时长」块（AAF-145 #14504，剪辑页签下选中页时显示在本页审核之后）：
 * 本页时长（只读）、尾部停顿（有讲稿的页，0～10 秒）或固定时长（没有讲稿的页，1～600 秒，说明「这页没有讲稿，按固定时长播放」）、
 * 目标时长（超时用超时色）。字段离开即保存，与拖动页尾手柄同一条指令（useCutEdits）；
 * 浏览模式或本页讲稿、配音任务进行中时只读。本页改过句间停顿时提示「配音待更新」与画板仍播旧配音。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { cn } from "@/lib/utils"
import { latestStepJobs } from "../presentation/PageSteps"
import { OVERTIME_FACTOR } from "../presentation/review"
import { inspectPageTiming } from "../presentation/timeline-adapter"
import { isJobActive, type ReviewRow } from "../review/review-rows"
import { TONE_TEXT } from "../review/risk-meta"
import { formatSeconds } from "../sense-ui/core/timeline/format"
import { SecondsField } from "./SecondsField"
import type { useCutEdits } from "./use-cut-edits"
import type { FocusedCut } from "./use-focused-cut"

export function PageTimingSection({
  cut,
  row,
  edits
}: {
  cut: FocusedCut
  row: ReviewRow
  edits: ReturnType<typeof useCutEdits>
}) {
  const timing = inspectPageTiming(cut.view, cut.timeline, row.index)
  if (!timing) return null
  const jobs = latestStepJobs(cut.review.jobs, cut.review.doc.uid, row.index)
  const busy =
    (jobs.TRANSCRIPT ? isJobActive(jobs.TRANSCRIPT) : false) ||
    (jobs.NARRATION ? isJobActive(jobs.NARRATION) : false)
  const readOnly = !cut.editable || busy
  const overtime = timing.durationMs / 1000 > row.targetSeconds * OVERTIME_FACTOR
  const commit = (valueMs: number) =>
    edits.commit({ kind: "resize-tail", page: row.index, valueMs })

  return (
    <section aria-label="时长" className="space-y-3 border-t p-4">
      <h3 className="font-medium text-sm">时长</h3>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground text-xs">本页时长</span>
        <span className="tabular-nums">{formatSeconds(timing.durationMs)} 秒</span>
      </div>
      {timing.tail && (
        <SecondsField
          label="尾部停顿（秒）"
          valueMs={timing.tail.valueMs}
          minMs={timing.tail.minMs}
          maxMs={timing.tail.maxMs}
          step={0.1}
          readOnly={readOnly}
          onCommit={commit}
        />
      )}
      {timing.fixed && (
        <SecondsField
          label="固定时长（秒）"
          valueMs={timing.fixed.valueMs}
          minMs={timing.fixed.minMs}
          maxMs={timing.fixed.maxMs}
          step={0.5}
          readOnly={readOnly}
          hint="这页没有讲稿，按固定时长播放"
          onCommit={commit}
        />
      )}
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">目标时长</span>
        <span className={cn("tabular-nums", overtime && TONE_TEXT.warning)}>
          目标 {row.targetSeconds} 秒
        </span>
      </div>
      {row.narration?.audioStale && (
        <p className={cn("flex items-center gap-1.5 text-xs", TONE_TEXT.warning)}>
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
          配音待更新：改过句间停顿，画板播放的仍是旧配音
        </p>
      )}
      {!cut.editable && <p className="text-muted-foreground text-xs">切换到编辑模式后可调整</p>}
    </section>
  )
}
