/**
 * 分页视图的画板接线（视图定义 v-paged，渲染器 sense.paged-player）：
 * 按类型「演示」的 zod 校验内容层与 layouts.paged，编译时间线，挂共用时钟与演讲者（助理关联的数字人），交给分页播放器；
 * PDF 页按本页比例显示（播放器负责，不改文档）；
 * 共用时钟（AAF-145 #14502）：本画板的时钟按画板 id 登记到编辑会话，监控区「剪辑」页签的时间线、播放器与同步讲稿读同一个时钟；
 * 进入编辑模式（焦点画板由浏览切到编辑）时向外壳发剪辑请求（右栏、底栏展开，底栏高度按时间线内容），监控区切到「剪辑」；退出编辑时结束请求，外壳恢复进入前的状态（12-20 修订）；
 * 控制栏的多页预览按钮由播放器自己开合舞台底部的浮层，不再打开监控区（12-20 修订，取代此前「多页预览放监控区」）；
 * 执行视图指令 paged.next / paged.prev / paged.toggle-play（手势控制经视图定义 v-paged 的 gestures 转来）；
 * 订阅编辑会话中本文档的选中对象并定位（不播放）：选中页定位到页开头，选中句定位到句开头；
 * 执行 presentation.play-page（从该页开头播到该页结尾停住）；
 * 播放器旁可开合同步讲稿（sense.synced-transcript，与播放器共用时钟）：画板宽时在右侧，窄时在下方；
 * 编辑模式下数字人过期时可「重新生成」本页（AAF-144；手动操作不受审核门控，12-20 修订）。时间线不再内嵌于画板（AAF-145 #14505）。
 * 数字人按需（12-20）：课程设定未开启 avatarEnabled 时不显示数字人节点与「重新生成」。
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
import { cutPanelHeight } from "../editing/cut-panel-height"
import { PLAY_PAGE_COMMAND, useEditingSessionStore } from "../editing/editing-session-store"
import { useCurrentPageStore } from "../presentation/current-page-store"
import { courseOf } from "../presentation/review"
import { usePresenter } from "../presentation/use-presenter"
import type { ViewRenderProps } from "../runtime/view-registry"
import { contentLayerSchema } from "../sense-ui/core/model/content.schema"
import { pagedViewSchema } from "../sense-ui/core/model/paged-view.schema"
import { useTimelineClock } from "../sense-ui/core/timeline/clock"
import { compilePaged, locatePaged } from "../sense-ui/core/timeline/paged-timeline"
import { PagedPlayer } from "../sense-ui/paged/paged-player"
import { SyncedTranscript } from "../sense-ui/paged/synced-transcript"
import { useCockpitStore } from "../shell/store"
import { useBoardId } from "../workspace/board-context"
import { useWorkspaceStore } from "../workspace/workspace-store"

export default function PresentationView({ doc, layout, mode, lastCommand }: ViewRenderProps) {
  const content = useMemo(() => contentLayerSchema.safeParse(doc.content), [doc.content])
  const view = useMemo(() => pagedViewSchema.safeParse(layout), [layout])
  const timeline = useMemo(
    () => (content.success && view.success ? compilePaged(view.data, content.data) : null),
    [content, view]
  )
  const clock = useTimelineClock(timeline?.durationMs ?? 0)
  const { presenter, digitalHuman } = usePresenter()
  const submitMedia = useSubmitSdocMedia()
  const [transcriptOpen, setTranscriptOpen] = useState(true)
  const editable = mode === "edit" && !doc.trashed
  // 数字人按需、默认关闭（12-20）：课程设定开启 avatarEnabled 才显示数字人
  const avatarOn = content.success && courseOf(content.data)?.avatarEnabled === true

  // 时钟登记到编辑会话（按画板 id）：监控区与属性区取焦点画板的时钟
  const boardId = useBoardId()
  const registerBoard = useEditingSessionStore((s) => s.registerBoard)
  const unregisterBoard = useEditingSessionStore((s) => s.unregisterBoard)
  useEffect(() => {
    if (!boardId) return
    registerBoard(boardId, { clock, docUid: doc.uid, editing: editable })
  }, [boardId, clock, doc.uid, editable, registerBoard])
  useEffect(() => {
    if (!boardId) return
    return () => unregisterBoard(boardId, clock)
  }, [boardId, clock, unregisterBoard])

  // 焦点画板由浏览切到编辑（AAF-145 12-20 修订）：把外壳重置为剪辑所需——右栏与底栏展开、监控区切到「剪辑」、
  // 底栏高度按时间线内容（工具栏 + 时间尺 + 可见轨道，开启数字人时多一条）；每次进入都重置，不沿用上次的手动拖动。
  // 退出编辑（或画板卸载）时结束请求，外壳恢复进入前的右栏、底栏开合与大小
  const focused = useWorkspaceStore((s) => boardId !== null && s.focusedId === boardId)
  const startClipEditing = useCockpitStore((s) => s.startClipEditing)
  const endClipEditing = useCockpitStore((s) => s.endClipEditing)
  const setMonitorTab = useEditingSessionStore((s) => s.setMonitorTab)
  const wasEditable = useRef(editable)
  const clipping = useRef(false)
  const clipHeight = cutPanelHeight(avatarOn)
  useEffect(() => {
    const entered = editable && !wasEditable.current
    wasEditable.current = editable
    if (!boardId) return
    if (!editable) {
      if (clipping.current) endClipEditing(boardId)
      clipping.current = false
      return
    }
    if (entered && focused && timeline) {
      clipping.current = true
      setMonitorTab(doc.uid, "cut")
    }
    // 剪辑期间可见轨道变化（开关数字人）时按新高度再设一次
    if (clipping.current) startClipEditing({ boardId, panelHeight: clipHeight })
  }, [
    editable,
    focused,
    timeline,
    boardId,
    doc.uid,
    clipHeight,
    startClipEditing,
    endClipEditing,
    setMonitorTab
  ])
  useEffect(() => {
    if (!boardId) return
    return () => {
      if (clipping.current) endClipEditing(boardId)
      clipping.current = false
    }
  }, [boardId, endClipEditing])

  // 编辑模式下数字人过期或未生成时「重新生成」：提交本页数字人任务，用当前演讲者的数字人；
  // 老师手动操作，不受审核门控（12-20 修订）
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

  const latest = useRef({ timeline, clock })
  latest.current = { timeline, clock }

  // 记下当前页，导入追加时插在它之后；订阅时钟只在页序变化时写入，本视图不随每帧重渲染
  const setCurrentPage = useCurrentPageStore((s) => s.setPage)
  useEffect(() => {
    const sync = () => {
      const compiled = latest.current.timeline
      if (compiled) setCurrentPage(doc.uid, locatePaged(compiled, clock.getTime()).index)
    }
    sync()
    return clock.subscribe(sync)
  }, [clock, doc.uid, setCurrentPage])

  // 视图指令（如手势转成的 paged.next）：每条只执行一次；挂载时已有的旧指令不执行
  const handled = useRef(lastCommand)

  // 编辑会话的选中对象（审核台与剪辑页签共用）：选中页定位到页开头、选中句定位到句开头，只定位不播放；画板翻页不回写选中
  const selection = useEditingSessionStore((s) => s.selection[doc.uid] ?? null)
  const selectedKey =
    selection === null
      ? null
      : selection.kind === "page"
        ? `page:${selection.index}`
        : `cue:${selection.page}:${selection.cueId}`
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在选中对象变化时定位，selection 由 selectedKey 代表
  useEffect(() => {
    if (!selection) return
    const { timeline: compiled, clock: player } = latest.current
    const pageIndex = selection.kind === "page" ? selection.index : selection.page
    const target = compiled?.pages[pageIndex]
    if (!target) return
    const cue =
      selection.kind === "cue" ? target.cues.find((item) => item.id === selection.cueId) : undefined
    player.pause()
    player.seek(target.startMs + (cue?.startMs ?? 0))
  }, [selectedKey])

  useEffect(() => {
    if (!lastCommand || lastCommand === handled.current) return
    handled.current = lastCommand
    const { timeline: compiled, clock: player } = latest.current
    if (!compiled) return
    const { index } = locatePaged(compiled, player.getTime())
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
      // 审核台「播放本页」：从本页开头播放到本页结尾停住（停在本页最后一刻，不翻到下一页）
      case PLAY_PAGE_COMMAND: {
        const page = lastCommand.payload?.page
        const target = typeof page === "number" ? compiled.pages[page] : undefined
        if (!target) break
        player.seek(target.startMs)
        player.playUntil(target.startMs + target.durationMs - 1)
        break
      }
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
            avatar={avatarOn}
            onRegenerateAvatar={editable && avatarOn ? regenerateAvatar : undefined}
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
    </div>
  )
}
