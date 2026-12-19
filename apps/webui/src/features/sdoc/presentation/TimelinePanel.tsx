/**
 * 时间线面板 sdoc.presentation-timeline（剪辑插件，编辑模式下显示在播放器下方）：
 * 按页排列时间条（宽度按页时长），条内标出句子与本页状态（手动讲稿、已配音、数字人）；点一页跳到该页并选中。
 * 选中页可改讲稿（离开输入框时保存：句子时间按字数估算，讲稿来源记为手动，数字人标为过期）。
 * 起草讲稿、配音、生成数字人提交为后端异步任务（AAF-144，submitSdocMedia）：配音与数字人各有「本页 / 全部页」；
 * 起草讲稿经弹层选页并填写要求（#14410），用当前数字人关联的助理写；
 * 结果由后端保存为新版本，任务事件（useSdocJobEvents）失效本文档后画板自动刷新。
 * 顶部显示本文档进行中的任务数与最新步骤，「查看任务」打开导入窗口的任务列表。
 * 只改配音单元（内容层），分页视图不变。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AudioLines, FileText, Loader2, PenLine, UserRound } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useVoiceConfig } from "@/lib/store/voice-config"
import { cn } from "@/lib/utils"
import type { SdocDocSummary } from "../data/fixtures"
import { useSdocJobs, useSubmitSdocMedia, useUpdateSdocDocContent } from "../data/queries"
import { JOB_KIND_LABELS } from "../import/ImportJobList"
import { SdocConflictError, type SdocMediaKind } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import {
  type ContentLayer,
  type NarrationData,
  narrationDataSchema,
  unitData
} from "../sense-ui/core/model/content.schema"
import {
  estimateCues,
  locatePaged,
  type PagedTimeline
} from "../sense-ui/core/timeline/paged-timeline"
import type { RealtimeClock } from "../sense-ui/paged/use-realtime-clock"
import { DigitalHumanSelect, useDigitalHumanChoice } from "./DigitalHumanSelect"
import {
  TranscriptDraftPopover,
  type TranscriptPageOption,
  type TranscriptScope
} from "./TranscriptDraftPopover"

interface TimelinePanelProps {
  doc: SdocDocSummary
  content: ContentLayer
  timeline: PagedTimeline
  clock: RealtimeClock
}

/** 配音、数字人的提交范围：本页或全部页 */
type MediaScope = "page" | "all"

const MEDIA_ACTIONS: { kind: SdocMediaKind; label: string }[] = [
  { kind: "TRANSCRIPT", label: "起草讲稿" },
  { kind: "NARRATION", label: "配音" },
  { kind: "AVATAR", label: "生成数字人" }
]

/** 页条上的状态标记 */
function PageMarks({ narration }: { narration: NarrationData | null }) {
  if (!narration) return null
  const manual = narration.transcriptMeta?.source === "manual"
  const avatar = narration.avatar
  return (
    <span className="absolute top-0.5 right-1 flex items-center gap-0.5 text-muted-foreground">
      {manual && <PenLine className="size-3" aria-label="手动讲稿" />}
      {narration.timing === "audio" && <AudioLines className="size-3" aria-label="已配音" />}
      {avatar && (
        <UserRound
          className={cn("size-3", avatar.stale && "text-amber-500")}
          aria-label={avatar.stale ? "数字人已过期" : "已生成数字人"}
        />
      )}
    </span>
  )
}

export function TimelinePanel({ doc, content, timeline, clock }: TimelinePanelProps) {
  const { assets, commands } = useSdocRuntime()
  const update = useUpdateSdocDocContent()
  const submit = useSubmitSdocMedia()
  const digitalHuman = useDigitalHumanChoice()
  const voice = useVoiceConfig((s) => s.ttsVoice)
  const { data: activeJobs } = useSdocJobs({ active: true })
  const { index: playingIndex } = locatePaged(timeline, clock.t)
  const [selected, setSelected] = useState(0)
  const page = timeline.pages[selected]
  const narration = unitData(content, page?.narration, narrationDataSchema)
  const [draft, setDraft] = useState(narration?.transcript ?? "")

  // 本文档进行中的媒体任务（新的在前）
  const docJobs = (activeJobs ?? []).filter(
    (job) => job.kind !== "IMPORT" && job.targetDoc?.uid === doc.uid
  )
  const latestJob = docJobs[0]

  // 换页或外部修改讲稿时同步输入框
  useEffect(() => setDraft(narration?.transcript ?? ""), [narration?.transcript])

  /** 写回本页配音单元 */
  const saveNarration = (next: NarrationData) => {
    const id = page?.narration
    const unit = id ? content.units[id] : undefined
    if (!id || !unit) return
    update.mutate(
      {
        uid: doc.uid,
        content: { ...content, units: { ...content.units, [id]: { ...unit, data: next } } }
      },
      {
        // 保存冲突由保存 hook 提示刷新，这里只提示其他失败
        onError: (error) => {
          if (!(error instanceof SdocConflictError)) {
            toast.error("保存失败", { description: error.message })
          }
        }
      }
    )
  }

  const saveTranscript = () => {
    if (!page?.narration || !narration || draft === narration.transcript) return
    // 讲稿手改：整页配音作废，句子时间回到估算；来源记为手动（保留 inputHash），数字人过期
    if (narration.audio?.source === "local") void assets.remove([narration.audio.id])
    const { audio: _audio, audioHash: _audioHash, ...rest } = narration
    saveNarration({
      ...rest,
      transcript: draft,
      cues: estimateCues(draft, page.narration),
      timing: "estimated",
      transcriptMeta: { ...narration.transcriptMeta, source: "manual" },
      avatar: narration.avatar ? { ...narration.avatar, stale: true } : undefined
    })
  }

  /** 提交配音或数字人任务 */
  const submitMedia = (kind: SdocMediaKind, scope: MediaScope) => {
    if (kind === "AVATAR" && !digitalHuman.id) {
      toast.error("请先选择数字人")
      return
    }
    submit.mutate(
      {
        kind,
        target: doc.uid,
        pages: scope === "page" ? [selected] : undefined,
        voice: kind === "NARRATION" && voice ? voice : undefined,
        digitalHumanId: kind === "AVATAR" ? (digitalHuman.id ?? undefined) : undefined,
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: () =>
          toast.success("已加入任务", {
            description: `${JOB_KIND_LABELS[kind]} · ${scope === "page" ? `第 ${selected + 1} 页` : "全部页"}`
          }),
        onError: (error) => toast.error("提交失败", { description: error.message })
      }
    )
  }

  /** 提交起草讲稿任务：所选页 + 附加要求；用当前数字人关联的助理写（未选时后端用本人默认助理） */
  const submitTranscript = ({
    scope,
    instruction
  }: {
    scope: TranscriptScope
    instruction: string
  }) => {
    const range = scope.pages
      ? scope.pages.length === 1
        ? `第 ${(scope.pages[0] ?? 0) + 1} 页`
        : `${scope.pages.length} 页`
      : "全部页"
    submit.mutate(
      {
        kind: "TRANSCRIPT",
        target: doc.uid,
        pages: scope.pages,
        // 只选一页手动讲稿是明确要求重写：覆盖（可在版本历史找回）；多页时手动页由后端跳过
        force: scope.force ? true : undefined,
        instruction: instruction || undefined,
        digitalHumanId: digitalHuman.id ?? undefined,
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: () =>
          toast.success("已加入任务", {
            description: `${JOB_KIND_LABELS.TRANSCRIPT} · ${range}${scope.skippedManual > 0 ? ` · 跳过 ${scope.skippedManual} 页手动讲稿` : ""}`
          }),
        onError: (error) => toast.error("提交失败", { description: error.message })
      }
    )
  }

  /** 起草讲稿弹层的页列表 */
  const transcriptPages: TranscriptPageOption[] = timeline.pages.map((item) => ({
    index: item.index,
    drafted: Boolean(item.narration),
    manual:
      unitData(content, item.narration, narrationDataSchema)?.transcriptMeta?.source === "manual"
  }))

  /** 本页范围的按钮是否可用：配音要有讲稿，数字人要已配音 */
  const pageActionReady = (kind: SdocMediaKind) => {
    if (!page?.narration) return false
    if (kind === "NARRATION") return Boolean(narration?.transcript.trim())
    if (kind === "AVATAR") return narration?.timing === "audio"
    return true
  }

  const sourceLabel = !narration?.transcript
    ? "无讲稿"
    : narration.transcriptMeta?.source === "manual"
      ? "手动讲稿"
      : narration.transcriptMeta?.source === "ai"
        ? "AI 讲稿"
        : "讲稿"

  return (
    <div className="flex shrink-0 flex-col gap-2 border-t bg-background/80 p-3">
      {docJobs.length > 0 && (
        <div className="flex items-center gap-2 text-muted-foreground text-xs">
          <Loader2 className="size-3.5 animate-spin" />
          <span className="min-w-0 flex-1 truncate">
            {docJobs.length} 个任务进行中
            {latestJob
              ? ` · ${JOB_KIND_LABELS[latestJob.kind]} ${latestJob.progress}%${latestJob.step ? ` · ${latestJob.step}` : ""}`
              : ""}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={() =>
              commands.dispatch({
                target: { kind: "focused" },
                type: "doc.import",
                payload: { target: doc.uid }
              })
            }
          >
            查看任务
          </Button>
        </div>
      )}
      <div className="flex h-10 gap-1 overflow-x-auto" role="listbox" aria-label="页时间线">
        {timeline.pages.map((item) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={item.index === selected}
            onClick={() => {
              setSelected(item.index)
              clock.seek(item.startMs)
            }}
            style={{ flexGrow: item.durationMs, minWidth: 48 }}
            className={cn(
              "relative shrink-0 overflow-hidden rounded-md border bg-muted text-left text-[11px]",
              item.index === selected && "border-primary",
              item.index === playingIndex && "bg-primary/10"
            )}
          >
            <span className="absolute top-0.5 left-1 text-muted-foreground tabular-nums">
              {item.index + 1}
            </span>
            <PageMarks narration={unitData(content, item.narration, narrationDataSchema)} />
            {item.cues.map((cue) => (
              <span
                key={cue.id}
                className="absolute bottom-1 h-1.5 rounded-full bg-primary/60"
                style={{
                  left: `${(cue.startMs / item.durationMs) * 100}%`,
                  width: `${((cue.endMs - cue.startMs) / item.durationMs) * 100}%`
                }}
              />
            ))}
          </button>
        ))}
      </div>
      <div className="flex items-start gap-2">
        {page?.narration ? (
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={saveTranscript}
              rows={3}
              placeholder={`第 ${selected + 1} 页的讲稿：按句号、问号、叹号分句，每句一条字幕`}
              className="min-h-16 resize-none text-sm"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline">
                <FileText />
                {sourceLabel}
              </Badge>
              <Badge variant={narration?.timing === "audio" ? "secondary" : "outline"}>
                <AudioLines />
                {narration?.timing === "audio" ? "已配音" : "估算时长"}
              </Badge>
              {narration?.avatar && (
                <Badge variant={narration.avatar.stale ? "destructive" : "secondary"}>
                  <UserRound />
                  {narration.avatar.stale ? "数字人已过期" : "已生成数字人"}
                </Badge>
              )}
            </div>
          </div>
        ) : (
          <p className="flex-1 text-muted-foreground text-sm">
            第 {selected + 1} 页没有讲稿（固定时长）
          </p>
        )}
        <div className="flex shrink-0 flex-col gap-1">
          {MEDIA_ACTIONS.map((action) => (
            <div key={action.kind} className="flex items-center gap-1">
              <span className="w-16 text-muted-foreground text-xs">{action.label}</span>
              {action.kind === "TRANSCRIPT" ? (
                <TranscriptDraftPopover
                  pages={transcriptPages}
                  current={selected}
                  disabled={submit.isPending}
                  onConfirm={submitTranscript}
                />
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-xs"
                    disabled={submit.isPending || !pageActionReady(action.kind)}
                    onClick={() => submitMedia(action.kind, "page")}
                  >
                    本页
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-xs"
                    disabled={submit.isPending}
                    onClick={() => submitMedia(action.kind, "all")}
                  >
                    全部页
                  </Button>
                </>
              )}
            </div>
          ))}
          <div className="flex items-center gap-1">
            <span className="w-16 text-muted-foreground text-xs">数字人</span>
            <DigitalHumanSelect choice={digitalHuman} disabled={submit.isPending} />
          </div>
        </div>
      </div>
    </div>
  )
}
