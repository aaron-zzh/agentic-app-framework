/**
 * 属性区「制作」块（AAF-145 #14504，原时间线面板的本页步骤条迁来）：
 * PageSteps 步骤条（讲稿 → 配音 → 数字人，未开启数字人时只有前两步），点配音或数字人提交本页任务，失败可重试；
 * 下方「重新配音本页」「重新生成数字人」（后者仅开启数字人时）与步骤条点击等价，不可用时说明原因。
 * 手动操作不带 reviewedOnly（12-20 修订）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { latestStepJobs, PageSteps, pageStepsOf } from "../presentation/PageSteps"
import { ReasonButton } from "../review/ReasonButton"
import { isJobActive, type ReviewRow } from "../review/review-rows"
import type { FocusedCut } from "./use-focused-cut"
import type { useMediaActions } from "./use-media-actions"

export function PageMediaSection({
  cut,
  row,
  media
}: {
  cut: FocusedCut
  row: ReviewRow
  media: ReturnType<typeof useMediaActions>
}) {
  const page = cut.timeline.pages[row.index]
  if (!page) return null
  const jobs = latestStepJobs(cut.review.jobs, cut.review.doc.uid, row.index)
  const narrationBusy = jobs.NARRATION ? isJobActive(jobs.NARRATION) : false
  const avatarBusy = jobs.AVATAR ? isJobActive(jobs.AVATAR) : false
  const voiced = row.narration?.timing === "audio"
  const steps = pageStepsOf(row.narration, page.durationMs, jobs).filter(
    (step) => media.avatarEnabled || step.kind !== "AVATAR"
  )
  const narrationReason = !row.hasTranscript
    ? "本页没有讲稿"
    : narrationBusy
      ? "配音生成中"
      : media.submitting
        ? "提交中"
        : null
  const avatarReason = !voiced
    ? "需先配音"
    : avatarBusy
      ? "数字人生成中"
      : !media.digitalHumanId
        ? "先在课程设定中选择讲解数字人"
        : media.submitting
          ? "提交中"
          : null

  return (
    <section aria-label="制作" className="space-y-3 border-t p-4">
      <h3 className="font-medium text-sm">制作</h3>
      {row.narrationId ? (
        <PageSteps
          steps={steps}
          onRun={(kind) => {
            if (kind === "NARRATION" || kind === "AVATAR") media.submitMedia(kind, [row.index])
          }}
          onRetry={media.retryJob}
        />
      ) : (
        <p className="text-muted-foreground text-sm">本页没有配音单元（固定时长）</p>
      )}
      <div className="flex flex-wrap gap-2">
        <ReasonButton
          size="sm"
          variant="outline"
          reason={narrationReason}
          onClick={() => media.submitMedia("NARRATION", [row.index])}
        >
          重新配音本页
        </ReasonButton>
        {media.avatarEnabled && (
          <ReasonButton
            size="sm"
            variant="outline"
            reason={avatarReason}
            onClick={() => media.submitMedia("AVATAR", [row.index])}
          >
            重新生成数字人
          </ReasonButton>
        )}
      </div>
    </section>
  )
}
