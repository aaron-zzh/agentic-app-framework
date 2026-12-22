/**
 * 属性区「本页审核」（AAF-144 #14418，见 ui-design.md「选中页时：本页审核」）：
 * 头部（返回课程设定、页号 · 章节、审核状态）、本页目标（只读，可跳到大纲修改）、讲稿（离开输入框即保存，见 use-save-transcript）、
 * 改稿提示、风险（超时随输入实时重算）、操作（通过 / 撤销通过、按要求重写、播放本页）与重写表单、本页讲稿任务状态。
 * 快捷键 A（焦点不在输入框时）通过本页；通过后选中当前筛选下的下一张未通过卡片。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ArrowLeft, Loader2, Play, RotateCw } from "lucide-react"
import { type KeyboardEvent, useEffect, useId, useState } from "react"
import { toast } from "sonner"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"
import { useEditingSessionStore } from "../editing/editing-session-store"
import {
  estimateSeconds,
  isAutoApproved,
  OVERTIME_FACTOR,
  type PageRisk,
  pageRate
} from "../presentation/review"
import { useSaveTranscript } from "../presentation/use-save-transcript"
import { TRANSCRIPT_INSTRUCTION_MAX } from "../runtime/resolvers"
import { pageCardId } from "./PageCard"
import { ReasonButton } from "./ReasonButton"
import { RiskBadge } from "./RiskBadge"
import { approveBlocker, filterRows, nextPendingIndex, type ReviewRow } from "./review-rows"
import { TONE_TEXT } from "./risk-meta"
import type { useReviewActions } from "./use-review-actions"
import type { FocusedReview } from "./use-review-rows"

const APPROVAL_LABELS: Record<ReviewRow["approval"], string> = {
  approved: "已通过",
  pending: "待审核",
  stale: "已改稿，待重新通过",
  none: "无讲稿"
}

/** 审核状态徽标；一键生成自动通过的页显示「自动通过」（#14419） */
function ApprovalBadge({ approval, auto }: { approval: ReviewRow["approval"]; auto: boolean }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        approval === "approved" && TONE_TEXT.success,
        approval === "stale" && TONE_TEXT.warning
      )}
    >
      {approval === "approved" && auto ? "自动通过" : APPROVAL_LABELS[approval]}
    </Badge>
  )
}

/** 字数（非空白字符，按码点） */
function charCount(text: string): number {
  let count = 0
  for (const ch of text) if (!/\s/u.test(ch)) count++
  return count
}

interface PageReviewPanelProps {
  data: FocusedReview
  row: ReviewRow
  actions: ReturnType<typeof useReviewActions>
  /** 「在大纲中修改」：取消选中并滚动到大纲中的本页 */
  onEditOutline: (index: number) => void
}

export function PageReviewPanel({ data, row, actions, onEditOutline }: PageReviewPanelProps) {
  const uid = data.doc.uid
  const select = useEditingSessionStore((s) => s.select)
  const filter = useEditingSessionStore((s) => s.reviewFilter[uid] ?? "all")
  const saveTranscript = useSaveTranscript()
  const [draft, setDraft] = useState(row.transcript)
  const [rewriteOpen, setRewriteOpen] = useState(false)
  const [instruction, setInstruction] = useState("")
  const transcriptId = useId()
  const instructionId = useId()

  // 换页或外部修改讲稿时同步输入框
  useEffect(() => setDraft(row.transcript), [row.transcript])
  // 换页时收起重写表单
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在页序变化时重置
  useEffect(() => {
    setRewriteOpen(false)
    setInstruction("")
  }, [row.index])

  const dirty = draft !== row.transcript
  const busy = row.transcriptJob !== null
  const rate = pageRate(row.narration, data.review.course)
  const liveSeconds = estimateSeconds(draft, rate)
  const liveOvertime = liveSeconds > row.targetSeconds * OVERTIME_FACTOR
  // 超时随输入实时重算；AI 风险保留到下次生成
  const risks: PageRisk[] = [
    ...row.risks.filter((risk) => risk.code !== "OVERTIME"),
    ...(liveOvertime && draft.trim()
      ? [
          {
            code: "OVERTIME" as const,
            note: `约 ${Math.round(liveSeconds)} 秒，目标 ${row.targetSeconds} 秒`
          }
        ]
      : [])
  ]
  const approveReason = approveBlocker(row, dirty)
  const manual = row.narration?.transcriptMeta?.source === "manual"

  const back = () => {
    select(uid, null)
    // 焦点回到原选中卡
    requestAnimationFrame(() => document.getElementById(pageCardId(uid, row.index))?.focus())
  }

  const save = () =>
    saveTranscript({
      uid,
      content: data.review.content,
      narrationId: row.narrationId,
      narration: row.narration,
      transcript: draft
    })

  const approve = () => {
    if (approveReason) {
      toast.error(approveReason)
      return
    }
    void actions.approve(row).then(() => {
      const next = nextPendingIndex(filterRows(data.rows, filter), row.index)
      if (next !== null) select(uid, { kind: "page", index: next })
    })
  }

  const submitRewrite = () => {
    if (busy) return
    actions.rewrite(row, instruction, () => {
      setRewriteOpen(false)
      setInstruction("")
    })
  }

  // 快捷键 A：焦点不在输入框时通过本页
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (target.closest("input, textarea, [contenteditable='true']")) return
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === "a" || event.key === "A") {
      event.preventDefault()
      if (row.approval !== "approved") approve()
    }
  }

  return (
    <section
      aria-label={`第 ${row.index + 1} 页审核`}
      className="space-y-4 p-4"
      onKeyDown={onKeyDown}
    >
      <p aria-live="polite" className="sr-only">
        {`第 ${row.index + 1} 页，${APPROVAL_LABELS[row.approval]}，${risks.length} 个风险`}
      </p>
      <header className="space-y-2">
        <Button variant="ghost" size="sm" className="-ml-2 h-7" onClick={back}>
          <ArrowLeft className="size-3.5" />
          课程设定
        </Button>
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate font-medium text-sm">
            第 {row.index + 1} 页{row.chapterTitle ? ` · ${row.chapterTitle}` : ""}
          </h2>
          <ApprovalBadge approval={row.approval} auto={isAutoApproved(row.narration)} />
        </div>
      </header>

      {row.outlinePage && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground text-xs">本页目标</span>
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => onEditOutline(row.index)}
            >
              在大纲中修改
            </Button>
          </div>
          {row.outlinePage.goal && <p className="text-sm">{row.outlinePage.goal}</p>}
          {row.outlinePage.points.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {row.outlinePage.points.map((point) => (
                <Badge key={point} variant="outline">
                  {point}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={transcriptId} className="font-normal text-muted-foreground text-xs">
          讲稿
        </Label>
        {row.approval === "approved" && dirty && (
          <Alert>
            <AlertDescription>保存后需要重新通过</AlertDescription>
          </Alert>
        )}
        <div className="relative" aria-busy={busy || undefined}>
          <Textarea
            id={transcriptId}
            value={draft}
            readOnly={busy || !row.narrationId}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={save}
            rows={6}
            placeholder={
              row.narrationId ? "本页讲稿：按句号、问号、叹号分句" : "本页没有配音单元（固定时长）"
            }
            className="field-sizing-content min-h-36 resize-none text-sm"
          />
          {busy && (
            <span className="absolute inset-0 flex items-center justify-center gap-2 rounded-md bg-background/70 text-sm">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
              正在重写本页讲稿
            </span>
          )}
        </div>
        <p
          className={cn(
            "flex justify-between text-muted-foreground text-xs tabular-nums",
            liveOvertime && TONE_TEXT.warning
          )}
        >
          <span>{charCount(draft)} 字</span>
          <span>
            约 {Math.round(liveSeconds)} 秒 / 目标 {row.targetSeconds} 秒
          </span>
        </p>
        {row.failedTranscriptJob && !busy && (
          <Alert variant="destructive">
            <AlertDescription>
              {row.failedTranscriptJob.failureMessage ?? "讲稿生成失败"}
            </AlertDescription>
            <AlertAction>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (row.failedTranscriptJob) actions.retryJob(row.failedTranscriptJob.uid)
                }}
              >
                <RotateCw className="size-3.5" />
                重试
              </Button>
            </AlertAction>
          </Alert>
        )}
      </div>

      <div className="space-y-1.5">
        <span className="text-muted-foreground text-xs">风险</span>
        {risks.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {row.hasTranscript ? "AI 自检未发现问题" : "还没有讲稿"}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {risks.map((risk) => (
              <li key={risk.code} className="flex items-start gap-2 text-sm">
                <RiskBadge risk={risk} />
                <span className="min-w-0 pt-0.5 text-muted-foreground text-xs">{risk.note}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {row.approval === "approved" ? (
          <ReasonButton
            size="sm"
            variant="outline"
            reason={actions.saving ? "正在保存" : null}
            onClick={() => actions.revoke(row)}
          >
            撤销通过
          </ReasonButton>
        ) : (
          <ReasonButton size="sm" reason={approveReason} onClick={approve}>
            通过
            <kbd className="rounded border px-1 font-mono text-[10px] opacity-70">A</kbd>
          </ReasonButton>
        )}
        <ReasonButton
          size="sm"
          variant="secondary"
          reason={busy ? "讲稿生成中" : !row.narrationId ? "本页没有讲稿" : null}
          onClick={() => setRewriteOpen((open) => !open)}
        >
          按要求重写
        </ReasonButton>
        <Button size="sm" variant="ghost" onClick={() => actions.playPage(row.index)}>
          <Play className="size-3.5" />
          播放本页
        </Button>
      </div>

      {rewriteOpen && (
        <div className="space-y-1.5 rounded-md border p-3">
          <Label htmlFor={instructionId} className="font-normal text-muted-foreground text-xs">
            重写要求
          </Label>
          <Textarea
            id={instructionId}
            value={instruction}
            maxLength={TRANSCRIPT_INSTRUCTION_MAX}
            rows={3}
            autoFocus
            placeholder="如：更口语一些，补一个生活中的例子"
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                submitRewrite()
              }
            }}
            className="resize-none text-sm"
          />
          <p className="flex justify-between text-muted-foreground text-xs">
            <span>{manual ? "会覆盖手动修改，可在版本历史找回" : ""}</span>
            <span className="tabular-nums">
              {instruction.length}/{TRANSCRIPT_INSTRUCTION_MAX}
            </span>
          </p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setRewriteOpen(false)}>
              取消
            </Button>
            <ReasonButton
              size="sm"
              reason={busy ? "讲稿生成中" : actions.submitting ? "提交中" : null}
              onClick={submitRewrite}
            >
              提交
            </ReasonButton>
          </div>
        </div>
      )}
    </section>
  )
}
