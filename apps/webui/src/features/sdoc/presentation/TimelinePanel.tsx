/**
 * 时间线面板 sdoc.presentation-timeline（剪辑插件，编辑模式下显示在播放器下方）：
 * 按页排列时间条（宽度按页时长），条内标出句子；点一页跳到该页并选中。
 * 选中页可改讲稿（离开输入框时保存，句子时间按字数估算）与「配音本页」（逐句合成语音，按实际时长对齐字幕）。
 * 只改该页的配音单元（内容层），分页视图不变。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { AudioLines, Loader2 } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useVoiceConfig } from "@/lib/store/voice-config"
import { cn } from "@/lib/utils"
import type { SdocDocSummary } from "../data/fixtures"
import { useUpdateSdocDocContent } from "../data/queries"
import { SdocConflictError } from "../runtime/resolvers"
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
import { narrate } from "./narrate"

interface TimelinePanelProps {
  doc: SdocDocSummary
  content: ContentLayer
  timeline: PagedTimeline
  clock: RealtimeClock
}

export function TimelinePanel({ doc, content, timeline, clock }: TimelinePanelProps) {
  const { assets } = useSdocRuntime()
  const update = useUpdateSdocDocContent()
  const voice = useVoiceConfig((s) => s.ttsVoice)
  const { index: playingIndex } = locatePaged(timeline, clock.t)
  const [selected, setSelected] = useState(0)
  const [busy, setBusy] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const page = timeline.pages[selected]
  const narration = unitData(content, page?.narration, narrationDataSchema)
  const [draft, setDraft] = useState(narration?.transcript ?? "")

  // 换页或外部修改讲稿时同步输入框
  useEffect(() => setDraft(narration?.transcript ?? ""), [narration?.transcript])
  useEffect(() => () => abortRef.current?.abort(), [])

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
    // 讲稿变了：配音作废，句子时间回到估算
    if (narration.audio?.source === "local") void assets.remove([narration.audio.id])
    saveNarration({
      transcript: draft,
      cues: estimateCues(draft, page.narration),
      timing: "estimated"
    })
  }

  const voicePage = async () => {
    if (!page?.narration || !draft.trim()) return
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    try {
      const result = await narrate(draft, voice, page.narration, controller.signal)
      const id = await assets.save(result.wav)
      if (narration?.audio?.source === "local") void assets.remove([narration.audio.id])
      saveNarration({
        transcript: draft,
        cues: result.cues,
        timing: "audio",
        audio: { source: "local", id, hint: { mediaType: "audio", durationMs: result.durationMs } }
      })
      toast.success(`第 ${selected + 1} 页已配音`, { description: `${result.cues.length} 句` })
    } catch (error) {
      if (!controller.signal.aborted) {
        toast.error("配音失败", { description: error instanceof Error ? error.message : undefined })
      }
    } finally {
      abortRef.current = null
      setBusy(false)
    }
  }

  return (
    <div className="flex shrink-0 flex-col gap-2 border-t bg-background/80 p-3">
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
      {page?.narration ? (
        <div className="flex items-start gap-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={saveTranscript}
            rows={3}
            placeholder={`第 ${selected + 1} 页的讲稿：按句号、问号、叹号分句，每句一条字幕`}
            className="min-h-16 flex-1 resize-none text-sm"
          />
          <div className="flex w-28 shrink-0 flex-col gap-1.5">
            <Button size="sm" onClick={() => void voicePage()} disabled={busy || !draft.trim()}>
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <AudioLines className="size-4" />
              )}
              {busy ? "配音中" : "配音本页"}
            </Button>
            <span className="text-center text-muted-foreground text-xs">
              {narration?.timing === "audio"
                ? "已配音"
                : narration?.transcript
                  ? "估算时长"
                  : "无讲稿"}
            </span>
          </div>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">第 {selected + 1} 页没有讲稿（固定时长）</p>
      )}
    </div>
  )
}
