/**
 * 分页视图的画板接线（视图定义 v-paged，渲染器 sense.paged-player）：
 * 按类型「演示」的 zod 校验内容层与 layouts.paged，编译时间线，挂实时时钟与演讲者（助理关联的数字人），交给分页播放器；
 * PDF 页按本页比例显示（播放器负责，不改文档）；
 * 执行视图指令 paged.next / paged.prev / paged.toggle-play（手势控制经视图定义 v-paged 的 gestures 转来）；
 * 播放器旁可开合同步讲稿（sense.synced-transcript，与播放器共用时钟）：画板宽时在右侧，窄时在下方；
 * 编辑模式下在播放器下方显示剪辑插件的时间线面板（垃圾箱中的文档不显示），数字人过期时可「重新生成」本页（AAF-144）。
 * 依赖 react-pdf（需要浏览器），由 builtin-views 以 next/dynamic 关闭服务端渲染后加载。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ScrollText } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { cn } from "@/lib/utils/index"
import { useSubmitSdocMedia } from "../data/queries"
import { useCurrentPageStore } from "../presentation/current-page-store"
import { TimelinePanel } from "../presentation/TimelinePanel"
import { usePresenter } from "../presentation/use-presenter"
import type { ViewRenderProps } from "../runtime/view-registry"
import { contentLayerSchema } from "../sense-ui/core/model/content.schema"
import { pagedViewSchema } from "../sense-ui/core/model/paged-view.schema"
import { compilePaged, locatePaged } from "../sense-ui/core/timeline/paged-timeline"
import { PagedPlayer } from "../sense-ui/paged/paged-player"
import { SyncedTranscript } from "../sense-ui/paged/synced-transcript"
import { useRealtimeClock } from "../sense-ui/paged/use-realtime-clock"

export default function PresentationView({ doc, layout, mode, lastCommand }: ViewRenderProps) {
  const content = useMemo(() => contentLayerSchema.safeParse(doc.content), [doc.content])
  const view = useMemo(() => pagedViewSchema.safeParse(layout), [layout])
  const timeline = useMemo(
    () => (content.success && view.success ? compilePaged(view.data, content.data) : null),
    [content, view]
  )
  const clock = useRealtimeClock(timeline?.durationMs ?? 0)
  const { presenter, digitalHuman } = usePresenter()
  const submitMedia = useSubmitSdocMedia()
  const [transcriptOpen, setTranscriptOpen] = useState(true)
  const editable = mode === "edit" && !doc.trashed

  // 编辑模式下数字人过期或未生成时「重新生成」：提交本页数字人任务，用当前演讲者的数字人
  const regenerateAvatar = (pageIndex: number) => {
    if (!digitalHuman) {
      toast.error("还没有可用的数字人")
      return
    }
    submitMedia.mutate(
      {
        kind: "AVATAR",
        target: doc.uid,
        pages: [pageIndex],
        // 单页即明确要求重做，强制重新生成
        force: true,
        digitalHumanId: String(digitalHuman.id),
        idempotencyKey: crypto.randomUUID()
      },
      {
        onSuccess: () =>
          toast.success("已加入任务", { description: `数字人 · 第 ${pageIndex + 1} 页` }),
        onError: (error) => toast.error("提交失败", { description: error.message })
      }
    )
  }

  // 记下当前页，导入追加时插在它之后（只在页序变化时写入）
  const pageIndex = timeline ? locatePaged(timeline, clock.t).index : 0
  const setCurrentPage = useCurrentPageStore((s) => s.setPage)
  useEffect(() => {
    setCurrentPage(doc.uid, pageIndex)
  }, [doc.uid, pageIndex, setCurrentPage])
  // 视图指令（如手势转成的 paged.next）：每条只执行一次；挂载时已有的旧指令不执行
  const handled = useRef(lastCommand)
  const latest = useRef({ timeline, clock })
  latest.current = { timeline, clock }
  useEffect(() => {
    if (!lastCommand || lastCommand === handled.current) return
    handled.current = lastCommand
    const { timeline: compiled, clock: player } = latest.current
    if (!compiled) return
    const { index } = locatePaged(compiled, player.t)
    const seekPage = (i: number) => {
      const target = compiled.pages[i]
      if (target) player.seek(target.startMs)
    }
    switch (lastCommand.type) {
      case "paged.next":
        seekPage(index + 1)
        break
      case "paged.prev":
        seekPage(index - 1)
        break
      case "paged.toggle-play":
        if (player.playing) player.pause()
        else player.play()
        break
    }
  }, [lastCommand])

  if (!content.success || !view.success || !timeline) {
    return (
      <p className="p-4 text-muted-foreground text-sm">
        这份文档还没有分页数据，或内容不合法（分页视图用于类型为「演示」的文档）
      </p>
    )
  }
  return (
    <div className="flex h-full flex-col">
      <div className="@container flex min-h-0 flex-1">
        <div className="flex min-h-0 w-full @2xl:flex-row flex-col">
          <PagedPlayer
            view={view.data}
            content={content.data}
            timeline={timeline}
            clock={clock}
            presenter={presenter}
            onRegenerateAvatar={editable ? regenerateAvatar : undefined}
            className="min-h-0 min-w-0 flex-1"
            toolbar={
              <button
                type="button"
                aria-label={transcriptOpen ? "收起讲稿" : "显示讲稿"}
                aria-pressed={transcriptOpen}
                onClick={() => setTranscriptOpen((open) => !open)}
                className={cn("rounded-md p-1.5 hover:bg-accent", transcriptOpen && "bg-accent")}
              >
                <ScrollText className="size-4" />
              </button>
            }
          />
          {transcriptOpen && (
            <SyncedTranscript
              timeline={timeline}
              clock={clock}
              className="@2xl:h-auto h-56 @2xl:w-80 shrink-0 border-t @2xl:border-t-0 @2xl:border-l"
            />
          )}
        </div>
      </div>
      {/* 垃圾箱中的文档只读：不显示时间线面板（讲稿与配音会保存内容层） */}
      {editable && (
        <TimelinePanel doc={doc} content={content.data} timeline={timeline} clock={clock} />
      )}
    </div>
  )
}
