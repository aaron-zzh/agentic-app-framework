/**
 * 视频视图（视图定义 v-video，AAF-148）：自动投影，播放文档里的视频（后端 sdocDocVideos：最新成片、内容视频单元、其余旧成片），
 * 系列取自 sdocDocSeries。只有一种看法：舞台（VideoStage，滚轮 / 上下滑 / ↑↓ 切视频）+ 底部视频列表（VideoRail）。
 * 播放队列 = 系列中前一份有视频的文档、本文档、后两份有视频的文档的视频，邻近文档的视频用 useSdocDocVideosOf 按需取（只取这几份，
 * 与单篇查询共用缓存键）；没有系列（或本文档不在系列中）时队列只有本文档的视频。
 * 切到另一份文档的视频（点卡片、手势、连播）时在同一画板打开那份文档并继续播放（board-open-intent），新文档仍用视频视图。
 * 没有视频时显示空状态：演示可直接打开导出对话框（presentation.record），系列中有下一篇时可跳过去。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronRight, Clapperboard, SquarePlay } from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useSdocDocSeries, useSdocDocVideos, useSdocDocVideosOf } from "../data/queries"
import { isOfType, SDOC_TYPE_CODES } from "../runtime/doc-types"
import type { SdocDocVideo } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import type { ViewRenderProps } from "../runtime/view-registry"
import {
  contentLayerSchema,
  sectionDataSchema,
  unitData
} from "../sense-ui/core/model/content.schema"
import {
  adjacentPlayable,
  buildQueue,
  neighborDocs,
  outlineTitles,
  queueIndexOf,
  videoKeyOf
} from "../video/playlist"
import { VideoStage } from "../video/VideoStage"
import { useVideoSettingsStore } from "../video/video-settings-store"
import { useBoardId } from "../workspace/board-context"
import {
  useBoardOpenIntent,
  useBoardOpenIntentStore,
  useOpenDocInBoard
} from "../workspace/board-open-intent"
import { useOpenDoc } from "../workspace/use-open-doc"

/** 视图的键：画板换文档时整体重建，播放状态不串到下一份 */
export function VideoView(props: ViewRenderProps) {
  return <VideoViewBody key={props.doc.uid} {...props} />
}

function VideoViewBody({ doc, lastCommand }: ViewRenderProps) {
  const boardId = useBoardId()
  const { commands } = useSdocRuntime()
  const intent = useBoardOpenIntent(boardId, doc.uid)
  const clearIntentParams = useBoardOpenIntentStore((s) => s.clearParams)
  // 打开意图的参数只读一次：从哪个视频开始、是否自动播放
  const [start] = useState(() => ({
    key: typeof intent?.params?.videoKey === "string" ? intent.params.videoKey : null,
    autoplay: intent?.params?.autoplay === true
  }))
  useEffect(() => {
    if (boardId) clearIntentParams(boardId)
  }, [boardId, clearIntentParams])

  // 焦点文档的大纲页标题（没有大纲或内容层不合法时为空，分页位置只显示页码）
  const titles = useMemo(() => {
    const content = contentLayerSchema.safeParse(doc.content)
    if (!content.success) return undefined
    const root = unitData(content.data, content.data.root, sectionDataSchema)
    return root?.outline ? outlineTitles(root.outline.pages) : undefined
  }, [doc.content])

  const autoplaySetting = useVideoSettingsStore((s) => s.autoplay)
  const videosQuery = useSdocDocVideos(doc.uid)
  const seriesQuery = useSdocDocSeries(doc.uid)
  const series = seriesQuery.data

  // 邻近文档（前 1 份、后 2 份）的视频：只取这几份，取回前不进入队列
  const neighbors = useMemo(() => neighborDocs(series), [series])
  const neighborResults = useSdocDocVideosOf(
    [...neighbors.prev, ...neighbors.next].map((item) => item.uid)
  )
  const prevResults = neighborResults.slice(0, neighbors.prev.length)
  const nextResults = neighborResults.slice(neighbors.prev.length)
  // 后面的文档按顺序接：某份还没取回时到此为止，保证顺序；取回前连播到末尾要等它
  const loadedNext: { uid: string; title: string; videos: SdocDocVideo[] }[] = []
  let pendingNext = false
  for (const [i, item] of neighbors.next.entries()) {
    const data = nextResults[i]?.data
    if (!data) {
      pendingNext = nextResults[i]?.isPending ?? false
      break
    }
    loadedNext.push({ uid: item.uid, title: item.title, videos: data })
  }
  const thisVideos = videosQuery.data
  const queue = buildQueue([
    ...neighbors.prev.flatMap((item, i) => {
      const data = prevResults[i]?.data
      return data ? [{ docUid: item.uid, docTitle: item.title, videos: data }] : []
    }),
    { docUid: doc.uid, docTitle: doc.title, videos: thisVideos ?? [] },
    ...loadedNext.map((item) => ({ docUid: item.uid, docTitle: item.title, videos: item.videos }))
  ])

  // 当前视频（本文档内的键）：没有指定时为本文档第一个可播放的视频
  const [currentKey, setCurrentKey] = useState<string | null>(start.key)
  const [autoPlay, setAutoPlay] = useState(start.autoplay)
  const [finished, setFinished] = useState(false)
  // 播完（或手势到头）时后面的文档还在取：取回后自动移过去
  const [waiting, setWaiting] = useState(false)
  const keyedIndex = currentKey ? queueIndexOf(queue, doc.uid, currentKey) : -1
  const index =
    keyedIndex >= 0
      ? keyedIndex
      : Math.max(
          0,
          queue.findIndex((item) => item.docUid === doc.uid && !item.older)
        )

  const openInBoard = useOpenDocInBoard()
  const openDoc = useOpenDoc()
  const onOpenDoc = useCallback(
    (uid: string, params?: { videoKey?: string; autoplay?: boolean }) => {
      if (boardId) openInBoard(boardId, uid, { view: "video", params })
      else openDoc(uid)
    },
    [boardId, openInBoard, openDoc]
  )

  /** 播放队列中的某个视频：本文档内直接切换，其他文档在同一画板打开并从该视频开始 */
  const playAt = useCallback(
    (target: number) => {
      const item = queue[target]
      if (!item) return
      setFinished(false)
      setWaiting(false)
      if (item.docUid === doc.uid) {
        setCurrentKey(videoKeyOf(item.video))
        setAutoPlay(true)
      } else {
        onOpenDoc(item.docUid, { videoKey: videoKeyOf(item.video), autoplay: true })
      }
    },
    [queue, doc.uid, onOpenDoc]
  )

  const step = useCallback(
    (delta: -1 | 1) => {
      const target = adjacentPlayable(queue, index, delta)
      if (target >= 0) playAt(target)
      else if (delta > 0) {
        if (pendingNext) setWaiting(true)
        else setFinished(true)
      }
    },
    [queue, index, playAt, pendingNext]
  )

  // 等待中的后一份文档取回了：继续播放；取完仍没有可播放的就是看完了
  useEffect(() => {
    if (!waiting) return
    const target = adjacentPlayable(queue, index, 1)
    if (target >= 0) playAt(target)
    else if (!pendingNext) {
      setWaiting(false)
      setFinished(true)
    }
  }, [waiting, queue, index, pendingNext, playAt])

  if (videosQuery.isPending) {
    return (
      <div className="flex h-full flex-col gap-3 p-3">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="min-h-0 flex-1" />
      </div>
    )
  }
  if (videosQuery.isError) {
    return (
      <p className="p-4 text-muted-foreground text-sm">
        视频列表取不到：{videosQuery.error.message}
      </p>
    )
  }

  if (videosQuery.data.length === 0) {
    const next = neighborDocs(series, 0, 1).next[0]
    const presentation = isOfType(doc, SDOC_TYPE_CODES.presentation)
    return (
      <div className="flex h-full items-center justify-center p-6">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SquarePlay />
            </EmptyMedia>
            <EmptyTitle>还没有视频</EmptyTitle>
            <EmptyDescription>
              {presentation
                ? "这份演示还没有导出过视频，导出后在这里播放"
                : "这份文档的内容里没有视频"}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            {presentation && !doc.trashed && (
              // 按下时本画板已成为焦点，导出对话框按焦点文档提交（与画板菜单「导出视频」相同）
              <Button
                onClick={() =>
                  commands.dispatch({ target: { kind: "focused" }, type: "presentation.record" })
                }
              >
                <Clapperboard />
                导出视频
              </Button>
            )}
            {next && (
              <Button variant="outline" onClick={() => onOpenDoc(next.uid, { autoplay: true })}>
                下一篇
                <ChevronRight />
              </Button>
            )}
          </EmptyContent>
        </Empty>
      </div>
    )
  }

  return (
    <VideoStage
      queue={queue}
      index={index}
      autoPlay={autoPlay}
      finished={finished}
      onPlayAt={playAt}
      onStep={step}
      onEnded={() => {
        // 连播：旧成片是手动点播的，播完即停
        if (autoplaySetting && !queue[index]?.older) step(1)
      }}
      onRestart={() => {
        const first = queue.findIndex((item) => item.docUid === doc.uid && !item.older)
        if (first >= 0) playAt(first)
      }}
      outlineTitles={titles}
      focusedDocUid={doc.uid}
      lastCommand={lastCommand}
    />
  )
}
