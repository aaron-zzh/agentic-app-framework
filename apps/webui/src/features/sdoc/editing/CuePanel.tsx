/**
 * 属性区「本句」面板（AAF-145 #14504，见 ui-design.md「句的面板」）：
 * - 头部：「← 第 3 页」回到所在页（选中改为页），标题「第 3 页 · 第 2 句」，本句时长；
 * - 句子：有字级时间时悬停看时刻、点字跳到该时刻；
 * - 停顿：「本句之后停顿（秒）」0～5；末句为「尾部停顿」并写页的尾部停顿；离开即保存，与拖动手柄同一条指令；
 * - 配音：已配音 / 估算，有句子音频时「试听本句」（播放头到句首、选区设为本句、播放到句尾停）；
 * - 操作：「重写这一句」（单页讲稿任务，要求限定只改这一句，本页为手动讲稿时提示会覆盖），「重新配音本页」（逐句按哈希复用）；
 * - 本页讲稿或配音任务进行中时，操作区盖转圈与「正在处理本页」，停顿只读。
 * 句子不存在（如讲稿已被重写）时回到所在页。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ArrowLeft, Headphones, Loader2 } from "lucide-react"
import { useEffect, useId, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { latestStepJobs } from "../presentation/PageSteps"
import { inspectCue } from "../presentation/timeline-adapter"
import { ReasonButton } from "../review/ReasonButton"
import { isJobActive, type ReviewRow } from "../review/review-rows"
import { TRANSCRIPT_INSTRUCTION_MAX } from "../runtime/resolvers"
import { formatSeconds } from "../sense-ui/core/timeline/format"
import { useEditingSessionStore } from "./editing-session-store"
import { SecondsField } from "./SecondsField"
import type { useCutEdits } from "./use-cut-edits"
import type { FocusedCut } from "./use-focused-cut"
import type { useMediaActions } from "./use-media-actions"

export function CuePanel({
  cut,
  row,
  cueId,
  edits,
  media
}: {
  cut: FocusedCut
  row: ReviewRow
  cueId: string
  edits: ReturnType<typeof useCutEdits>
  media: ReturnType<typeof useMediaActions>
}) {
  const uid = cut.review.doc.uid
  const select = useEditingSessionStore((s) => s.select)
  const [rewriteOpen, setRewriteOpen] = useState(false)
  const [instruction, setInstruction] = useState("")
  const instructionId = useId()
  const info = inspectCue(cut.review.review.content, cut.timeline, row.index, cueId)

  // 句子不存在（讲稿被重写、句子 id 变了）时回到所在页
  const missing = info === null
  useEffect(() => {
    if (missing) select(uid, { kind: "page", index: row.index })
  }, [missing, select, uid, row.index])
  // 换句时收起重写表单
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在句子变化时重置
  useEffect(() => {
    setRewriteOpen(false)
    setInstruction("")
  }, [cueId])

  if (!info) return null
  const { cue, index, isLast, pageStartMs } = info
  const jobs = latestStepJobs(cut.review.jobs, uid, row.index)
  const transcriptBusy = jobs.TRANSCRIPT ? isJobActive(jobs.TRANSCRIPT) : false
  const narrationBusy = jobs.NARRATION ? isJobActive(jobs.NARRATION) : false
  const busy = transcriptBusy || narrationBusy
  const manual = row.narration?.transcriptMeta?.source === "manual"
  const clock = cut.clock

  const savePause = (valueMs: number) =>
    edits.commit(
      isLast
        ? { kind: "resize-tail", page: row.index, valueMs }
        : { kind: "set-pause", page: row.index, cueId: cue.id, valueMs }
    )

  const audition = () => {
    if (!clock) return
    const startMs = pageStartMs + cue.startMs
    const endMs = pageStartMs + cue.endMs
    clock.seek(startMs)
    clock.setRange({ startMs, endMs })
    clock.playUntil(endMs)
  }

  const submitRewrite = () => {
    if (transcriptBusy) return
    media.rewriteCue(row.index, index, cue.text, instruction)
    setRewriteOpen(false)
    setInstruction("")
  }

  return (
    <section aria-label={`第 ${row.index + 1} 页第 ${index + 1} 句`} className="space-y-4 p-4">
      <header className="space-y-2">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2 h-7"
          onClick={() => select(uid, { kind: "page", index: row.index })}
        >
          <ArrowLeft className="size-3.5" />第 {row.index + 1} 页
        </Button>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-medium text-sm">
            第 {row.index + 1} 页 · 第 {index + 1} 句
          </h2>
          <span className="text-muted-foreground text-xs tabular-nums">
            {formatSeconds(info.durationMs)} 秒
          </span>
        </div>
      </header>

      <div className="space-y-1.5">
        <span className="text-muted-foreground text-xs">句子</span>
        <p className="text-sm leading-6">
          {cue.words && cue.words.length > 0
            ? cue.words.map((word) => (
                <button
                  key={`${word.beginIndex}-${word.startMs}`}
                  type="button"
                  title={`${formatSeconds(word.startMs - cue.startMs)} 秒`}
                  onClick={() => clock?.seek(pageStartMs + word.startMs)}
                  className="rounded-sm hover:bg-primary/10"
                >
                  {word.text}
                </button>
              ))
            : cue.text}
        </p>
      </div>

      <SecondsField
        label={isLast ? "尾部停顿（秒）" : "本句之后停顿（秒）"}
        valueMs={info.pauseMs}
        minMs={info.pauseRange.minMs}
        maxMs={info.pauseRange.maxMs}
        step={0.1}
        readOnly={!cut.editable || busy}
        hint={!isLast && row.narration?.timing === "audio" ? "改句间停顿后需更新配音" : undefined}
        onCommit={savePause}
      />

      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs">
          <span className="text-muted-foreground">配音</span>
          <Badge variant="outline">{info.voiced ? "已配音" : "估算"}</Badge>
          {row.narration?.audioStale && (
            <Badge variant="outline" className="text-amber-600 dark:text-amber-400">
              配音待更新
            </Badge>
          )}
        </span>
        {info.voiced && (
          <Button size="sm" variant="ghost" onClick={audition} disabled={!clock}>
            <Headphones className="size-3.5" />
            试听本句
          </Button>
        )}
      </div>

      <div className="relative space-y-2" aria-busy={busy || undefined}>
        <div className="flex flex-wrap gap-2">
          <ReasonButton
            size="sm"
            variant="secondary"
            reason={transcriptBusy ? "讲稿生成中" : null}
            onClick={() => setRewriteOpen((open) => !open)}
          >
            重写这一句
          </ReasonButton>
          <ReasonButton
            size="sm"
            variant="outline"
            reason={!row.hasTranscript ? "本页没有讲稿" : narrationBusy ? "配音生成中" : null}
            onClick={() => media.submitMedia("NARRATION", [row.index])}
          >
            重新配音本页
          </ReasonButton>
        </div>
        {rewriteOpen && (
          <div className="space-y-1.5 rounded-md border p-3">
            <Label htmlFor={instructionId} className="font-normal text-muted-foreground text-xs">
              重写要求（可空）
            </Label>
            <Textarea
              id={instructionId}
              value={instruction}
              maxLength={TRANSCRIPT_INSTRUCTION_MAX}
              rows={3}
              autoFocus
              placeholder="如：更口语一些"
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
              <span>{manual ? "会覆盖手动修改，可在版本历史找回" : "其余句子保持不变"}</span>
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
                reason={transcriptBusy ? "讲稿生成中" : media.submitting ? "提交中" : null}
                onClick={submitRewrite}
              >
                提交
              </ReasonButton>
            </div>
          </div>
        )}
        {busy && (
          <span className="absolute inset-0 flex items-center justify-center gap-2 rounded-md bg-background/70 text-sm">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
            正在处理本页
          </span>
        )}
      </div>
    </section>
  )
}
