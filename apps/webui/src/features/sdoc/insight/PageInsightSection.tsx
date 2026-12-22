/**
 * 属性区「AI 解读」块（AAF-145 #14506，见 design.md「AI 解读」）：浏览模式（当前页）与编辑模式（选中页）共用。
 * - 有解读时显示摘要、要点与术语（默认收起：摘要两行，点「展开」看全部，12-20 修订三），标明 AI 生成或已人工修改；没有时「解读本页」（按需生成，消耗 AI 积分）；
 * - 「重新解读」：解读已人工修改时先确认「将覆盖人工修改」并强制重做，否则不强制（输入未变时后端跳过）；
 * - 本页解读任务进行中显示进度，失败可重试；成功但跳过本页时（报告 report.skipped）显示「内容未变，沿用已有解读」或「已人工修改，未覆盖」；结果随任务事件刷新文档缓存显示；
 * - 仅编辑模式（editable）可改写摘要、要点、术语（保存即来源记为 manual）与删除解读。
 * 任务列表经 TanStack Query（useSdocJobs），编辑草稿为组件本地状态。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean } from "@aaf/hooks"
import { Info, Loader2, Pencil, RotateCw, Sparkles, Trash2 } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Textarea } from "@/components/ui/textarea"
import { useSdocJobs } from "../data/queries"
import { ReasonButton } from "../review/ReasonButton"
import type { FocusedReview } from "../review/use-review-rows"
import { InsightBody } from "./InsightBody"
import {
  findPageInsight,
  INSIGHT_JOB_KINDS,
  INSIGHT_LIMITS,
  INSIGHT_SKIP_TEXT,
  insightJobState,
  isInsightEmpty,
  manualInsight,
  pointsFromText,
  pointsToText,
  termsFromText,
  termsToText
} from "./insight"
import { useInsightActions } from "./use-insight-actions"

/** 编辑中的草稿：要点与术语按行编辑 */
interface TextDraft {
  summary: string
  points: string
  terms: string
}

export function PageInsightSection({
  data,
  pageIndex,
  editable,
  heading: Heading = "h3"
}: {
  data: FocusedReview
  pageIndex: number
  /** 编辑模式：可改写与删除 */
  editable: boolean
  heading?: "h2" | "h3"
}) {
  const uid = data.doc.uid
  const content = data.review.content
  const section = data.review.pages[pageIndex]?.section
  const { data: jobs = [] } = useSdocJobs({ kinds: INSIGHT_JOB_KINDS })
  const actions = useInsightActions(uid, content)
  const found = findPageInsight(content, section)
  const insight = found?.insight ?? null
  const hasInsight = insight !== null && !isInsightEmpty(insight)
  const manual = insight?.source === "manual"
  const state = insightJobState(jobs, uid, pageIndex)
  const [draft, setDraft] = useState<TextDraft | null>(null)
  const overwrite = useBoolean(false)
  const removing = useBoolean(false)
  const summaryId = useId()
  const pointsId = useId()
  const termsId = useId()

  // 换页时放弃草稿
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在页序变化时重置
  useEffect(() => setDraft(null), [pageIndex])

  const generateReason = data.doc.trashed
    ? "文档在垃圾箱中"
    : !section
      ? INSIGHT_SKIP_TEXT.noSection
      : state.active
        ? "正在解读"
        : actions.submitting
          ? "提交中"
          : draft
            ? "先保存或取消修改"
            : null

  const regenerate = () => {
    if (manual) overwrite.onTrue()
    else actions.generate(pageIndex, false)
  }

  const startEdit = () => {
    if (!insight) return
    setDraft({
      summary: insight.summary,
      points: pointsToText(insight.points),
      terms: termsToText(insight.terms)
    })
  }

  const saveDraft = () => {
    if (!found || !draft) return
    const next = manualInsight(found.insight, {
      summary: draft.summary,
      points: pointsFromText(draft.points),
      terms: termsFromText(draft.terms)
    })
    actions.save(found.id, next, () => setDraft(null))
  }

  return (
    <section aria-label="AI 解读" className="space-y-3 p-4" aria-busy={state.active !== null}>
      <div className="flex items-center justify-between gap-2">
        <Heading className="flex items-center gap-1.5 font-medium text-sm">
          <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
          AI 解读
        </Heading>
        {hasInsight && <Badge variant="outline">{manual ? "已人工修改" : "AI 生成"}</Badge>}
      </div>

      {state.active && (
        <div className="space-y-1.5" aria-live="polite">
          <p className="flex items-center gap-2 text-sm">
            <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
            正在解读本页{state.active.step ? ` · ${state.active.step}` : ""}
          </p>
          <Progress value={state.active.progress} aria-label="解读进度" />
        </div>
      )}

      {state.failed && (
        <Alert variant="destructive">
          <AlertDescription>{state.failed.failureMessage ?? "解读失败"}</AlertDescription>
          <AlertAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (state.failed) actions.retryJob(state.failed.uid)
              }}
            >
              <RotateCw className="size-3.5" />
              重试
            </Button>
          </AlertAction>
        </Alert>
      )}

      {state.skipped === "failed" ? (
        <Alert variant="destructive">
          <AlertDescription>{INSIGHT_SKIP_TEXT.failed}</AlertDescription>
          <AlertAction>
            <ReasonButton
              variant="outline"
              size="sm"
              reason={generateReason}
              onClick={() => actions.generate(pageIndex, manual)}
            >
              <RotateCw className="size-3.5" />
              重试
            </ReasonButton>
          </AlertAction>
        </Alert>
      ) : (
        state.skipped && (
          // 成功但跳过本页：说明沿用或保留的原因，不当作新生成的结果
          <Alert aria-live="polite">
            <Info aria-hidden="true" />
            <AlertDescription>{INSIGHT_SKIP_TEXT[state.skipped]}</AlertDescription>
          </Alert>
        )
      )}

      {draft ? (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={summaryId} className="font-normal text-muted-foreground text-xs">
              摘要
            </Label>
            <Textarea
              id={summaryId}
              value={draft.summary}
              maxLength={INSIGHT_LIMITS.summary}
              rows={3}
              onChange={(event) => setDraft({ ...draft, summary: event.target.value })}
              className="field-sizing-content resize-none text-sm"
            />
            <p className="text-right text-muted-foreground text-xs tabular-nums">
              {draft.summary.length}/{INSIGHT_LIMITS.summary}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={pointsId} className="font-normal text-muted-foreground text-xs">
              要点（每行一条，至多 {INSIGHT_LIMITS.points} 条）
            </Label>
            <Textarea
              id={pointsId}
              value={draft.points}
              rows={4}
              onChange={(event) => setDraft({ ...draft, points: event.target.value })}
              className="field-sizing-content resize-none text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={termsId} className="font-normal text-muted-foreground text-xs">
              术语（每行「术语：解释」，至多 {INSIGHT_LIMITS.terms} 个）
            </Label>
            <Textarea
              id={termsId}
              value={draft.terms}
              rows={3}
              onChange={(event) => setDraft({ ...draft, terms: event.target.value })}
              className="field-sizing-content resize-none text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDraft(null)}>
              取消
            </Button>
            <ReasonButton size="sm" reason={actions.saving ? "正在保存" : null} onClick={saveDraft}>
              保存
            </ReasonButton>
          </div>
        </div>
      ) : hasInsight && insight ? (
        <InsightBody key={pageIndex} insight={insight} collapsible />
      ) : (
        !state.active && (
          <p className="text-muted-foreground text-sm">
            还没有解读。AI
            会读取本页画面、文字与讲稿，概括本页讲了什么、要点与术语；按需生成，会消耗 AI 积分。
          </p>
        )
      )}

      {!draft && (
        <div className="flex flex-wrap items-center gap-2">
          {hasInsight ? (
            <ReasonButton size="sm" variant="outline" reason={generateReason} onClick={regenerate}>
              <Sparkles className="size-3.5" />
              重新解读
            </ReasonButton>
          ) : (
            <ReasonButton
              size="sm"
              reason={generateReason}
              onClick={() => actions.generate(pageIndex, false)}
            >
              <Sparkles className="size-3.5" />
              解读本页
            </ReasonButton>
          )}
          {editable && found && (
            <>
              <ReasonButton
                size="sm"
                variant="ghost"
                reason={state.active ? "正在解读" : null}
                onClick={startEdit}
              >
                <Pencil className="size-3.5" />
                修改
              </ReasonButton>
              <ReasonButton
                size="sm"
                variant="ghost"
                reason={state.active ? "正在解读" : actions.saving ? "正在保存" : null}
                onClick={removing.onTrue}
              >
                <Trash2 className="size-3.5" />
                删除
              </ReasonButton>
            </>
          )}
        </div>
      )}

      <AlertDialog open={overwrite.value} onOpenChange={overwrite.setValue}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>重新解读本页</AlertDialogTitle>
            <AlertDialogDescription>
              将覆盖人工修改，可在版本历史找回；重新解读会消耗 AI 积分。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={overwrite.onFalse}>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                overwrite.onFalse()
                actions.generate(pageIndex, true)
              }}
            >
              覆盖并重新解读
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={removing.value} onOpenChange={removing.setValue}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除本页解读</AlertDialogTitle>
            <AlertDialogDescription>删除后可在版本历史找回，也可重新解读。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={removing.onFalse}>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                removing.onFalse()
                if (found) actions.remove(found.id)
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
