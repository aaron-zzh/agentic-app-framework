/**
 * 演示在浏览模式下的属性区（AAF-145 12-20 修订）：只显示文档属性与预览相关的信息，不提供编辑入口。
 * - 当前页：页序、页标题（pageTitleOf）、所在章节（大纲）、本页时长；当前页取自播放时记下的页序（useCurrentPageStore）；
 * - AI 解读（AAF-145 #14506）：当前页的解读，只读；没有时可「解读本页」；
 * - 播放：总时长、已配音页数、数字人是否显示（课程设定 avatarEnabled，只读）；
 * - 文档属性：由调用方传入。
 * 审核、讲稿编辑、课程设定表单与大纲编辑只在编辑模式出现（ReviewProperties）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { ReactNode } from "react"
import { useFocusedCut } from "../editing/use-focused-cut"
import { PageInsightSection } from "../insight/PageInsightSection"
import { useCurrentPageStore } from "../presentation/current-page-store"
import { timelineSummary } from "../presentation/timeline-adapter"
import type { FocusedReview } from "../review/use-review-rows"
import { formatClock } from "../sense-ui/core/timeline/format"
import { pageTitleOf } from "../sense-ui/core/timeline/paged-timeline"

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  )
}

export function PlaybackProperties({
  data,
  docProperties
}: {
  data: FocusedReview
  docProperties: ReactNode
}) {
  const uid = data.doc.uid
  const cut = useFocusedCut(data)
  const current = useCurrentPageStore((s) => s.pages[uid] ?? 0)
  const content = data.review.content
  const compiled = cut?.timeline.pages[current]
  const page = cut?.view.pages[current]
  const row = data.rows.find((item) => item.index === current)
  const summary = cut ? timelineSummary(content, cut.timeline) : null

  return (
    <>
      {cut && compiled && (
        <section className="border-b p-4" aria-label="当前页">
          <h2 className="mb-2 font-medium text-sm">当前页</h2>
          <Row label="页">
            <span className="tabular-nums">
              {current + 1} / {cut.timeline.pages.length}
            </span>
          </Row>
          <Row label="标题">{(page && pageTitleOf(page, content)) ?? "—"}</Row>
          <Row label="章节">{row?.chapterTitle ?? "—"}</Row>
          <Row label="时长">
            <span className="tabular-nums">{formatClock(compiled.durationMs)}</span>
          </Row>
        </section>
      )}
      {cut && compiled && (
        <div className="border-b">
          <PageInsightSection data={data} pageIndex={current} editable={false} heading="h2" />
        </div>
      )}
      {summary && (
        <section className="border-b p-4" aria-label="播放">
          <h2 className="mb-2 font-medium text-sm">播放</h2>
          <Row label="总时长">
            <span className="tabular-nums">{formatClock(summary.durationMs)}</span>
          </Row>
          <Row label="配音">
            <span className="tabular-nums">
              已配音 {summary.voiced} / {summary.pages} 页
            </span>
          </Row>
          <Row label="数字人">{cut?.avatarEnabled ? "显示" : "不显示"}</Row>
          <p className="pt-1 text-muted-foreground text-xs">
            切换到编辑模式可审核、修改讲稿与课程设定
          </p>
        </section>
      )}
      <section aria-label="文档属性">
        <h2 className="mb-2 px-4 pt-4 font-medium text-sm">文档属性</h2>
        {docProperties}
      </section>
    </>
  )
}
