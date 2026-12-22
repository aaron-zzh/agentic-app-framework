/**
 * 监控区「剪辑」页签正文（AAF-145 #14503）：焦点演示经适配器投影为轨道，渲染时间线（sense-ui/widgets/timeline）与右侧操作。
 * 只在编辑模式出现（浏览模式没有「剪辑」页签，多页预览在画板底部浮层，12-20 修订）：
 * - 完整时间线；拖动手柄时按预览指令重新投影（不写文档），松开写入一次（useCutEdits），只写时间数据不提交任务；
 * - 选中对象与审核页签共用（编辑会话 selection[uid]），选中时属性区收起则自动展开；
 * - 缩放与吸附存编辑会话（按文档 uid）；配音轨的波形经 usePageWaveforms 解码，加载中或失败时画按句的简易条。
 * 焦点画板的演示视图尚未登记时钟时显示骨架。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useMemo, useState } from "react"
import { Skeleton } from "@/components/ui/skeleton"
import { applyTimelineEdit, presentationTracks, TRACK_IDS } from "../presentation/timeline-adapter"
import { useAsideAutoOpen } from "../review/ReviewTab"
import type { ApprovalState } from "../review/review-rows"
import { formatSeconds } from "../sense-ui/core/timeline/format"
import type { TimelineEdit, TimelineSelection } from "../sense-ui/core/timeline/model"
import { compilePaged, locatePaged } from "../sense-ui/core/timeline/paged-timeline"
import { Timeline } from "../sense-ui/widgets/timeline/Timeline"
import { CutToolbarActions } from "./CutToolbarActions"
import { cutViewOf, useEditingSessionStore } from "./editing-session-store"
import { useCutEdits } from "./use-cut-edits"
import type { FocusedCut } from "./use-focused-cut"
import { useMediaActions } from "./use-media-actions"
import { usePageWaveforms } from "./use-waveform"

const SNAP_TRACKS = [TRACK_IDS.transcript]

function selectionKey(selection: TimelineSelection | null): string | null {
  if (!selection) return null
  return selection.kind === "page" ? `p${selection.index}` : `c${selection.page}:${selection.cueId}`
}

function CutSkeleton() {
  return (
    <div className="space-y-2 p-3" aria-busy="true">
      <Skeleton className="h-6 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-7 w-full" />
    </div>
  )
}

export function CutTab({ cut }: { cut: FocusedCut }) {
  const uid = cut.review.doc.uid
  const selection = useEditingSessionStore((s) => s.selection[uid] ?? null)
  const select = useEditingSessionStore((s) => s.select)
  const viewState = useEditingSessionStore((s) => cutViewOf(s, uid))
  const setCutView = useEditingSessionStore((s) => s.setCutView)
  useAsideAutoOpen(selectionKey(selection))

  if (!cut.clock) return <CutSkeleton />
  return (
    <CutTimeline
      cut={cut}
      clock={cut.clock}
      selection={selection}
      onSelect={(next) => select(uid, next)}
      pxPerSecond={viewState.pxPerSecond}
      snap={viewState.snap}
      onZoomChange={(pxPerSecond) => setCutView(uid, { pxPerSecond })}
      onSnapChange={(snap) => setCutView(uid, { snap })}
    />
  )
}

function CutTimeline({
  cut,
  clock,
  selection,
  onSelect,
  pxPerSecond,
  snap,
  onZoomChange,
  onSnapChange
}: {
  cut: FocusedCut
  clock: NonNullable<FocusedCut["clock"]>
  selection: TimelineSelection | null
  onSelect: (selection: TimelineSelection | null) => void
  pxPerSecond: number | null
  snap: boolean
  onZoomChange: (pxPerSecond: number) => void
  onSnapChange: (snap: boolean) => void
}) {
  const { review, view, timeline, avatarEnabled } = cut
  const content = review.review.content
  const [preview, setPreview] = useState<TimelineEdit | null>(null)
  const edits = useCutEdits(cut)
  const media = useMediaActions(review)
  const waveforms = usePageWaveforms(content, view, true)
  const approvals = useMemo(
    () => new Map<number, ApprovalState>(review.rows.map((row) => [row.index, row.approval])),
    [review.rows]
  )

  // 拖动预览：按预览指令重新编译与投影，不写文档
  const previewed = useMemo(() => {
    const change = preview ? applyTimelineEdit(content, view, preview) : null
    if (!change) return { content, view, timeline }
    const nextContent = change.content ?? content
    const nextView = change.view ?? view
    return { content: nextContent, view: nextView, timeline: compilePaged(nextView, nextContent) }
  }, [preview, content, view, timeline])

  const data = useMemo(
    () =>
      presentationTracks({
        docUid: review.doc.uid,
        content: previewed.content,
        view: previewed.view,
        timeline: previewed.timeline,
        jobs: review.jobs,
        avatarEnabled,
        editable: true,
        approvals,
        waveforms
      }),
    [review.doc.uid, previewed, review.jobs, avatarEnabled, approvals, waveforms]
  )

  const describeTime = useCallback(
    (ms: number) => `${formatSeconds(ms)} 秒，第 ${locatePaged(timeline, ms).index + 1} 页`,
    [timeline]
  )

  return (
    <Timeline
      data={data}
      clock={clock}
      selection={selection}
      onSelect={onSelect}
      onPreviewEdit={setPreview}
      onCommitEdit={edits.commit}
      pxPerSecond={pxPerSecond}
      onZoomChange={onZoomChange}
      snap={snap}
      onSnapChange={onSnapChange}
      canUndo={edits.canUndo}
      canRedo={edits.canRedo}
      onUndo={edits.undo}
      onRedo={edits.redo}
      editable
      describeTime={describeTime}
      snapTrackIds={SNAP_TRACKS}
      label="剪辑时间线"
      actions={<CutToolbarActions cut={cut} media={media} />}
    />
  )
}
