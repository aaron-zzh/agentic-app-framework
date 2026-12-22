/**
 * 审核页签的工具栏（AAF-144 #14418）：左组为进度与「只看有风险」，右组为「全部通过（无风险的页）」、大纲状态与按钮、「生成视频」。
 * 不可用的按钮保持可聚焦并说明原因（ReasonButton）。「确认大纲」「生成视频」先经 ConfirmDialog 确认；
 * 生成视频在可用时于按钮旁显示扣费前提示「N 页待生成配音与数字人，预计 X 秒、约 Y 积分」（#14419，积分取后端预估，取不到时省略；未开启数字人时只说配音），
 * 确认框同一句；确认后配音 →（开启数字人时）数字人 → 导出，只处理审核通过的页。窄屏时整栏换行。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Loader2 } from "lucide-react"
import { useId, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Switch } from "@/components/ui/switch"
import { useSdocCourseEstimate } from "../data/queries"
import type { ReviewFilter } from "../editing/editing-session-store"
import { ReasonButton } from "./ReasonButton"
import {
  approvableRows,
  approveAllBlocker,
  generateCourseBlocker,
  latestJob,
  type OutlineState,
  productionEstimate,
  productionPrompt,
  type ReviewProgress,
  type ReviewRow
} from "./review-rows"
import type { useReviewActions } from "./use-review-actions"
import type { FocusedReview } from "./use-review-rows"

const OUTLINE_LABELS: Record<OutlineState, string> = {
  none: "未生成",
  running: "生成中",
  failed: "生成失败",
  draft: "草稿",
  approved: "已确认"
}

interface ReviewToolbarProps {
  data: FocusedReview
  rows: ReviewRow[]
  progress: ReviewProgress
  outlineState: OutlineState
  filter: ReviewFilter
  onFilterChange: (filter: ReviewFilter) => void
  actions: ReturnType<typeof useReviewActions>
}

export function ReviewToolbar({
  data,
  rows,
  progress,
  outlineState,
  filter,
  onFilterChange,
  actions
}: ReviewToolbarProps) {
  const switchId = useId()
  const [confirmOutlineOpen, setConfirmOutlineOpen] = useState(false)
  const [generateOpen, setGenerateOpen] = useState(false)
  const approvable = approvableRows(rows)
  const approveAllReason = actions.saving ? "正在保存" : approveAllBlocker(rows)
  const avatarEnabled = data.review.course.avatarEnabled === true
  const generateReason = generateCourseBlocker({
    rows,
    jobs: data.jobs,
    docUid: data.doc.uid,
    avatarEnabled,
    digitalHumanId: data.review.course.digitalHumanId
  })
  const estimate = productionEstimate(rows)
  // 扣费前预估（#14419）：只在「生成视频」可用时向后端取，与实际结算同源；取不到时省略积分
  const { data: remoteEstimate } = useSdocCourseEstimate({
    uid: data.doc.uid,
    versionNo: data.doc.versionNo,
    pages: estimate.pages,
    enabled: generateReason === null
  })
  const prompt = productionPrompt(estimate, remoteEstimate ?? null, avatarEnabled)
  const percent = progress.total > 0 ? (progress.approved / progress.total) * 100 : 0
  const outlineJob = latestJob(data.jobs, data.doc.uid, "OUTLINE")

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-3 py-1.5">
      <div className="flex items-center gap-2 text-xs">
        <span aria-live="polite" className="tabular-nums">
          已通过 {progress.approved} / 共 {progress.total} 页
        </span>
        <Progress value={percent} aria-label="审核进度" className="w-24" />
      </div>
      <div className="flex items-center gap-1.5">
        <Switch
          id={switchId}
          size="sm"
          checked={filter === "risky"}
          onCheckedChange={(checked) => onFilterChange(checked ? "risky" : "all")}
        />
        <Label htmlFor={switchId} className="font-normal text-xs">
          只看有风险（{progress.risky}）
        </Label>
      </div>
      {progress.total === 0 && outlineState !== "approved" && (
        <span className="text-muted-foreground text-xs">大纲确认后起草讲稿</span>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <ReasonButton
          variant="outline"
          size="sm"
          reason={approveAllReason}
          onClick={() => void actions.approveAll(approvable)}
        >
          全部通过（无风险 {approvable.length} 页）
        </ReasonButton>
        <Badge variant="secondary" aria-label={`大纲：${OUTLINE_LABELS[outlineState]}`}>
          {outlineState === "running" && <Loader2 className="animate-spin" aria-hidden="true" />}
          大纲：{OUTLINE_LABELS[outlineState]}
        </Badge>
        {outlineState === "none" && (
          <ReasonButton
            variant="outline"
            size="sm"
            reason={actions.submitting ? "提交中" : null}
            onClick={actions.generateOutline}
          >
            生成大纲
          </ReasonButton>
        )}
        {outlineState === "running" && (
          <ReasonButton variant="outline" size="sm" reason="大纲生成中">
            确认大纲
          </ReasonButton>
        )}
        {outlineState === "failed" && outlineJob && (
          <ReasonButton
            variant="outline"
            size="sm"
            reason={null}
            onClick={() => actions.retryJob(outlineJob.uid)}
          >
            重试大纲
          </ReasonButton>
        )}
        {outlineState === "draft" && (
          <ReasonButton
            variant="outline"
            size="sm"
            reason={actions.saving ? "正在保存" : null}
            onClick={() => setConfirmOutlineOpen(true)}
          >
            确认大纲
          </ReasonButton>
        )}
        {generateReason === null && (
          <span aria-live="polite" className="text-muted-foreground text-xs tabular-nums">
            {prompt}
          </span>
        )}
        <ReasonButton
          size="sm"
          reason={generateReason ?? (actions.submitting ? "提交中" : null)}
          onClick={() => setGenerateOpen(true)}
        >
          生成视频
        </ReasonButton>
      </div>
      <ConfirmDialog
        open={confirmOutlineOpen}
        onOpenChange={setConfirmOutlineOpen}
        title="确认大纲"
        description="确认后按大纲起草讲稿，手动修改过的页不覆盖。"
        confirmText="确认并起草讲稿"
        onConfirm={actions.confirmOutline}
      />
      <ConfirmDialog
        open={generateOpen}
        onOpenChange={setGenerateOpen}
        title="生成视频"
        description={`${prompt}。${
          estimate.skipped > 0 ? `${estimate.skipped} 页未通过，将跳过。` : ""
        }完成后自动导出视频；积分以实际生成时长为准。`}
        confirmText="生成"
        onConfirm={() => actions.generateCourse(estimate.pages)}
      />
    </div>
  )
}
