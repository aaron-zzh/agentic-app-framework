/**
 * 分页播放器 sense.paged-player：分页视图的渲染器（复合组件），是 (视图, 内容, t) → 画面的纯函数，外加播放控件。
 * - 舞台按设计尺寸画，整体等比缩放到容器；浏览时 PDF 页的舞台高度跟随本页比例（没有留边），逐帧渲染按设计尺寸（比例不同时留深色边）；
 * - 当前页：背景（PDF 页、图片或纯色）→ 各图层节点（按 timing 与动效预设求样式）；
 * - 换页：进入页开头按转场预设同时画上一页最后一刻与本页；
 * - 视图级轨道（数字人）画在最上层，用全片时间；
 * - 海报帧：未开始播放时，首页画成动效播完后的样子（如封面标题），开始播放后从头求值；
 * - 配音：本页有音频时随时间播放，偏差超过 150 ms 时以音频为准校正时钟。
 * 时间来自外部传入的时钟（实时时钟或逐帧时钟），播放器自己不计时；不用 CSS 过渡与动画。
 * 播放控件（浏览与编辑时）：鼠标移到舞台上时两侧显示翻页箭头；控制栏右侧开合底部多页预览（sense.carousel-cards，页缩略图）。
 * 控件不属于画面，逐帧渲染时不画，因此不受上一条约束。
 * 须在浏览器中加载（react-pdf 依赖 DOM），宿主负责只在客户端挂载。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft, ChevronRight, GalleryHorizontal, Pause, Play } from "lucide-react"
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Document, pdfjs } from "react-pdf"
import { cn } from "../core/cn"
import {
  type ContentLayer,
  headingDataSchema,
  narrationDataSchema,
  pdfDataSchema,
  pdfPageSize,
  unitData
} from "../core/model/content.schema"
import type { Layer, Page, PagedView } from "../core/model/paged-view.schema"
import { type CompiledPage, locatePaged, type PagedTimeline } from "../core/timeline/paged-timeline"
import {
  type MotionStyle,
  nodeMotionStyle,
  settledLocal,
  transitionStyles
} from "../motion/presets"
import { type CarouselCard, CarouselCards } from "../widgets/carousel-cards"
import { AvatarOverlay } from "./avatar-overlay"
import {
  type AvatarPlayback,
  type CaptionDrag,
  frameStyle,
  ImageBackground,
  type NodeContext,
  PageNodeBody,
  PDF_LETTERBOX,
  PdfPageNode,
  type Presenter,
  useAssetUrl
} from "./paged-nodes"
import type { RealtimeClock } from "./use-realtime-clock"

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString()

const PDFJS_ASSETS = "https://cdn.jsdelivr.net/npm/pdfjs-dist"
// 中文等 CID 字体要靠 cMap；public/ 中没有这些文件，按 pdfjs 版本取 CDN
// disableFontFace：内嵌字体不交给浏览器 FontFace（Firefox 字体校验会拒绝部分子集字体，报 font load failed），由 pdf.js 按字形路径绘制
const PDF_OPTIONS = {
  cMapUrl: `${PDFJS_ASSETS}@${pdfjs.version}/cmaps/`,
  cMapPacked: true,
  standardFontDataUrl: `${PDFJS_ASSETS}@${pdfjs.version}/standard_fonts/`,
  disableFontFace: true
}
const AUDIO_DRIFT_MS = 150

export interface PagedPlayerProps {
  view: PagedView
  content: ContentLayer
  timeline: PagedTimeline
  clock: RealtimeClock
  presenter?: Presenter
  /**
   * 编辑模式下提交某页（页序从 0）的数字人任务（AAF-144）；提供时数字人在过期或未生成时显示「重新生成」。
   * 浏览与逐帧渲染不提供
   */
  onRegenerateAvatar?: (pageIndex: number) => void
  /** 显示播放控件；逐帧渲染时关闭。浏览时 PDF 页舞台跟随本页比例，逐帧渲染按设计尺寸（见 stageHeightOf） */
  controls?: boolean
  /** 播放控件右端的附加按钮（如宿主的讲稿开关） */
  toolbar?: React.ReactNode
  className?: string
}

function styleOf(motion: MotionStyle): React.CSSProperties {
  return { opacity: motion.opacity, transform: motion.transform, clipPath: motion.clipPath }
}

/**
 * 浏览时本页的舞台高度：PDF 页按本页比例（宽取设计宽，高取偶数），没有留边；其余页按设计尺寸。
 * 逐帧渲染不用，按设计尺寸画，比例不同时 PDF 页留深色边。
 */
function stageHeightOf(page: Page, content: ContentLayer, design: PagedView["design"]): number {
  if (page.background.kind !== "pdf-page") return design.height
  const pdf = unitData(content, page.background.bind, pdfDataSchema)
  if (!pdf) return design.height
  const size = pdfPageSize(pdf, page.background.page)
  return Math.min(
    Math.max(Math.round((design.width * size.height) / size.width / 2) * 2, 320),
    3840
  )
}

/**
 * 图层从设计高度 from 换到舞台高度 to：字幕与数字人贴底，随底边移动；铺满整页的（如背景）高随舞台；
 * 其余按中心点等比移动，大小不变。只改呈现，不改文档。
 */
function fitLayers(layers: Layer[], from: number, to: number): Layer[] {
  if (from === to) return layers
  const k = to / from
  return layers.map((layer) => ({
    ...layer,
    nodes: layer.nodes.map((node) => {
      const { y, h } = node.frame
      if (node.widget === "caption" || node.widget === "avatar") {
        return { ...node, frame: { ...node.frame, y: y + to - from } }
      }
      if (y <= 0 && h >= from) return { ...node, frame: { ...node.frame, h: to } }
      return { ...node, frame: { ...node.frame, y: Math.round((y + h / 2) * k - h / 2) } }
    })
  }))
}

/** 视图中用到的 PDF 单元（全文档一个） */
function pdfUnitOf(view: PagedView): string | undefined {
  for (const page of view.pages)
    if (page.background.kind === "pdf-page") return page.background.bind
  return undefined
}

/** 多页预览中缩略图的尺寸（屏幕像素，16:9）；页按本页比例等比放入，留深色边 */
const THUMB = { w: 176, h: 99 }
/** 缩略图只画背景、文字与图片：三维、雨窗等实时特效与图集不在缩略图里跑 */
const THUMB_WIDGETS = new Set(["text", "image"])

/** 一页的静态缩略图：按浏览时的舞台尺寸排，缩到缩略图大小；PDF 页按缩略图像素直接画，不画整页大图再缩 */
function PageThumb({
  page,
  content,
  design
}: {
  page: Page
  content: ContentLayer
  design: PagedView["design"]
}) {
  const height = stageHeightOf(page, content, design)
  const scale = Math.min(THUMB.w / design.width, THUMB.h / height)
  const box = { w: design.width * scale, h: height * scale }
  const left = (THUMB.w - box.w) / 2
  const top = (THUMB.h - box.h) / 2
  const background = page.background
  const pdf =
    background.kind === "pdf-page" ? unitData(content, background.bind, pdfDataSchema) : null
  const ctx: NodeContext = { content, local: 0 }
  const layers = fitLayers(
    page.layers.filter((layer) => !layer.hidden),
    design.height,
    height
  )
  return (
    <div className="absolute inset-0" style={{ background: PDF_LETTERBOX }}>
      {pdf && background.kind === "pdf-page" ? (
        <PdfPageNode
          page={background.page}
          pageSize={pdfPageSize(pdf, background.page)}
          frame={{ x: left, y: top, w: box.w, h: box.h }}
        />
      ) : (
        <div
          className="absolute overflow-hidden bg-white"
          style={{
            left,
            top,
            width: design.width,
            height,
            transform: `scale(${scale})`,
            transformOrigin: "0 0"
          }}
        >
          {background.kind === "color" && (
            <div className="absolute inset-0" style={{ background: background.color }} />
          )}
          {background.kind === "image" && (
            <ImageBackground content={content} bind={background.bind} fit={background.fit} />
          )}
          {layers.flatMap((layer) =>
            layer.nodes
              .filter((node) => THUMB_WIDGETS.has(node.widget))
              .map((node) => (
                <div key={node.id} style={frameStyle(node.frame)}>
                  <PageNodeBody node={node} ctx={ctx} />
                </div>
              ))
          )}
        </div>
      )}
    </div>
  )
}

/** 页的标题：第一个绑定标题单元的文字节点 */
function pageTitleOf(page: Page, content: ContentLayer): string | undefined {
  for (const layer of page.layers)
    for (const node of layer.nodes) {
      if (node.widget !== "text") continue
      const heading = unitData(content, node.bind, headingDataSchema)
      if (heading) return heading.text
    }
  return undefined
}

/** 底部多页预览：卡片轨道（sense.carousel-cards），封面为页缩略图，点卡片跳到该页开头；只在换页时重画 */
const PageRail = memo(function PageRail({
  view,
  content,
  timeline,
  index,
  pdfUrl,
  pdfPending,
  onSelect
}: {
  view: PagedView
  content: ContentLayer
  timeline: PagedTimeline
  index: number
  pdfUrl: string | null
  /** PDF 地址尚在加载：先不画缩略图 */
  pdfPending: boolean
  onSelect: (index: number) => void
}) {
  const items: CarouselCard[] = view.pages.map((page, i) => ({
    id: page.id,
    title: pageTitleOf(page, content) ?? `第 ${i + 1} 页`,
    subtitle: clockText(timeline.pages[i]?.durationMs ?? 0),
    badge: String(i + 1),
    cover: <PageThumb page={page} content={content} design={view.design} />
  }))
  const rail = (
    <CarouselCards
      items={items}
      active={index}
      onSelect={onSelect}
      title="页面"
      cardWidth={THUMB.w}
      aspect={THUMB.w / THUMB.h}
    />
  )
  // 缩略图中的 PDF 页须在 <Document> 之内；与舞台各自加载同一文件
  return (
    <div className="shrink-0 border-t bg-background">
      {pdfPending ? null : pdfUrl ? (
        <Document file={pdfUrl} options={PDF_OPTIONS} loading={null}>
          {rail}
        </Document>
      ) : (
        rail
      )}
    </div>
  )
})

/** 舞台左右两侧的翻页箭头：鼠标移到舞台上才显示，圆形半透明底 */
function StageArrow({
  side,
  disabled,
  onClick
}: {
  side: "prev" | "next"
  disabled: boolean
  onClick: () => void
}) {
  if (disabled) return null
  const Icon = side === "prev" ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      aria-label={side === "prev" ? "上一页" : "下一页"}
      onClick={onClick}
      className={cn(
        "absolute top-1/2 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white opacity-0 backdrop-blur-sm transition-opacity duration-150 hover:bg-black/55 focus-visible:opacity-100 group-hover/stage:opacity-100",
        side === "prev" ? "left-3" : "right-3"
      )}
    >
      <Icon className="size-5" />
    </button>
  )
}

function Layers({
  layers,
  ctx,
  durationMs
}: {
  layers: Layer[]
  ctx: NodeContext
  durationMs: number
}) {
  return (
    <>
      {layers
        .filter((layer) => !layer.hidden)
        .flatMap((layer) =>
          layer.nodes.map((node) => {
            const motion = nodeMotionStyle(node, ctx.local, durationMs)
            if (!motion) return null
            return (
              <div key={node.id} style={{ ...frameStyle(node.frame), ...styleOf(motion) }}>
                <PageNodeBody node={node} ctx={ctx} />
              </div>
            )
          })
        )}
    </>
  )
}

/** 一页在页内时刻 local 的画面 */
function PageScene({
  page,
  compiled,
  local,
  content,
  presenter,
  caption,
  width,
  height
}: {
  page: Page
  compiled: CompiledPage
  local: number
  content: ContentLayer
  presenter?: Presenter
  caption?: CaptionDrag
  width: number
  height: number
}) {
  const cue = compiled.cues.find((item) => local >= item.startMs && local < item.endMs)
  const ctx: NodeContext = { content, local, cue, presenter, caption }
  const background = page.background
  const pdf =
    background.kind === "pdf-page" ? unitData(content, background.bind, pdfDataSchema) : null
  return (
    <div className="absolute inset-0 overflow-hidden bg-white">
      {background.kind === "color" && (
        <div className="absolute inset-0" style={{ background: background.color }} />
      )}
      {background.kind === "image" && (
        <ImageBackground content={content} bind={background.bind} fit={background.fit} />
      )}
      {background.kind === "pdf-page" && pdf && (
        <PdfPageNode
          page={background.page}
          pageSize={pdfPageSize(pdf, background.page)}
          frame={{ x: 0, y: 0, w: width, h: height }}
        />
      )}
      <Layers layers={page.layers} ctx={ctx} durationMs={compiled.durationMs} />
    </div>
  )
}

/** 本页配音：播放时按页内时间播放音频，偏差过大时以音频校正时钟 */
function usePageAudio(
  url: string | null,
  clock: RealtimeClock,
  pageStartMs: number,
  local: number
) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在换页或开始、暂停时重新定位
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !url) return
    if (!clock.playing) {
      audio.pause()
      return
    }
    audio.currentTime = local / 1000
    void audio.play().catch(() => {})
  }, [url, clock.playing, pageStartMs])

  const lastLocal = useRef(local)
  useEffect(() => {
    const audio = audioRef.current
    const jumped = Math.abs(local - lastLocal.current) > 500
    lastLocal.current = local
    if (!audio || !url || !clock.playing || audio.ended) return
    // 拖动进度条等跳转：把音频移到新位置；正常播放：偏差过大时以音频为准
    if (jumped) {
      audio.currentTime = local / 1000
      return
    }
    if (audio.paused) return
    const audioMs = audio.currentTime * 1000
    if (Math.abs(audioMs - local) > AUDIO_DRIFT_MS) clock.correct(pageStartMs + audioMs)
  }, [url, clock, local, pageStartMs])

  return audioRef
}

function clockText(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

export function PagedPlayer({
  view,
  content,
  timeline,
  clock,
  presenter,
  onRegenerateAvatar,
  controls = true,
  toolbar,
  className
}: PagedPlayerProps) {
  const design = view.design
  // 每页的舞台高度：浏览时 PDF 页跟随本页比例，逐帧渲染一律按设计尺寸；只随视图与内容变，不每帧重算
  const stageHeights = useMemo(
    () =>
      view.pages.map((page) =>
        controls ? stageHeightOf(page, content, view.design) : view.design.height
      ),
    [view, content, controls]
  )
  const stageRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  // 字幕拖动后的偏移：全片共用，是画板运行状态，不改文档
  const [captionOffset, setCaptionOffset] = useState({ x: 0, y: 0 })
  // 底部多页预览的开合：画板运行状态
  const [railOpen, setRailOpen] = useState(false)
  // 多页预览的选页回调保持不变，预览不随每帧时间重画
  const gotoRef = useRef<(i: number) => void>(() => {})
  const selectPage = useCallback((i: number) => gotoRef.current(i), [])

  // 舞台按本页尺寸等比缩放到容器并居中
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBox({ w: entry.contentRect.width, h: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const pdf = unitData(content, pdfUnitOf(view), pdfDataSchema)
  const pdfUrl = useAssetUrl(pdf?.asset)
  // 平台文件 PDF 经鉴权异步取地址；取到前不渲染含 pdf-page 的舞台与缩略图（<Page> 必须在 <Document> 内）
  const pdfPending = Boolean(pdf?.asset) && !pdfUrl
  const { index, page: compiled, local, cue } = locatePaged(timeline, clock.t)
  const sourcePage = view.pages[index]
  const sourcePrev = view.pages[index - 1]
  const prevCompiled = timeline.pages[index - 1]
  const narration = unitData(content, sourcePage?.narration, narrationDataSchema)
  const audioUrl = useAssetUrl(narration?.audio)
  const audioRef = usePageAudio(audioUrl, clock, compiled?.startMs ?? 0, local)
  // 预加载下一页：配音提前取地址并缓冲；PDF 页提前画好（见 scene 中隐藏的下一页）
  const sourceNext = view.pages[index + 1]
  const nextNarration = unitData(content, sourceNext?.narration, narrationDataSchema)
  const nextAudioUrl = useAssetUrl(controls ? nextNarration?.audio : undefined)

  if (!sourcePage || !compiled) return null
  const width = design.width
  const height = stageHeights[index] ?? design.height
  const stage = { width, height }
  const scale = Math.min(box.w / width, box.h / height) || 0
  const offsetX = (box.w - width * scale) / 2
  const offsetY = (box.h - height * scale) / 2
  // 本页、转场中的上一页与视图级轨道都按本页舞台高度排；舞台高度等于设计高度时原样返回
  const page = { ...sourcePage, layers: fitLayers(sourcePage.layers, design.height, height) }
  const prevPage = sourcePrev && {
    ...sourcePrev,
    layers: fitLayers(sourcePrev.layers, design.height, height)
  }
  const nextCompiled = timeline.pages[index + 1]
  // 下一页是 PDF 页时提前挂载（不可见）：翻页时同一实例变为当前页，画布已画好，不闪白
  const nextPage =
    controls && sourceNext && nextCompiled && sourceNext.background.kind === "pdf-page"
      ? {
          ...sourceNext,
          layers: fitLayers(
            sourceNext.layers,
            design.height,
            stageHeights[index + 1] ?? design.height
          )
        }
      : null
  // 海报帧：暂停且停在某页开头（打开时、翻页后）时，画该页转场与入场动效都播完后的样子，
  // 不停在转场第一帧（上一页与本页各占一半）；拖进度条停在转场中途时照常画中间状态。逐帧渲染不用
  const poster = controls && !clock.playing && local === 0
  const sceneLocal = poster ? settledLocal(page, compiled.durationMs) : local
  const transition = page.transition
  const inTransition =
    !poster &&
    transition &&
    transition.preset !== "none" &&
    prevPage &&
    prevCompiled &&
    local < transition.durationMs
  const styles =
    inTransition && transition ? transitionStyles(transition, local / transition.durationMs) : null
  // 只在有播放控件（浏览与编辑）时可拖字幕；逐帧渲染按文档位置画
  const caption: CaptionDrag | undefined = controls
    ? { offset: captionOffset, scale, design: stage, onMove: setCaptionOffset }
    : undefined
  const avatarPlayback: AvatarPlayback = {
    data: narration?.avatar,
    pageLocal: local,
    playing: clock.playing,
    voiced: narration?.timing === "audio",
    onRegenerate: onRegenerateAvatar ? () => onRegenerateAvatar(index) : undefined
  }
  const trackCtx: NodeContext = { content, local: clock.t, cue, presenter, avatar: avatarPlayback }
  const tracks = fitLayers(
    (view.tracks ?? []).filter((layer) => !layer.hidden),
    design.height,
    height
  )
  const avatarNodes = tracks.flatMap((layer) =>
    layer.nodes.filter((node) => node.widget === "avatar")
  )
  const trackLayers = tracks.map((layer) => ({
    ...layer,
    nodes: layer.nodes.filter((node) => node.widget !== "avatar")
  }))

  const goto = (i: number) => {
    const target = timeline.pages[i]
    if (target) clock.seek(target.startMs)
  }
  gotoRef.current = goto
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") goto(index + 1)
    else if (e.key === "ArrowLeft") goto(index - 1)
    else if (e.key === " ") clock.playing ? clock.pause() : clock.play()
    else return
    e.preventDefault()
  }

  const scene = (
    <div
      className="absolute top-0 left-0 shadow-lg"
      style={{
        width,
        height,
        transform: `translate(${offsetX}px, ${offsetY}px) scale(${scale})`,
        transformOrigin: "0 0"
      }}
    >
      {/* 上一页、本页、预挂载的下一页放在同一数组并按页 id 作 key：翻页时实例随页移动，PDF 画布不重画 */}
      {[
        styles && prevPage && prevCompiled ? (
          <div key={prevPage.id} className="absolute inset-0" style={styleOf(styles.prev)}>
            <PageScene
              page={prevPage}
              compiled={prevCompiled}
              local={prevCompiled.durationMs - 1}
              content={content}
              presenter={presenter}
              caption={caption}
              width={width}
              height={height}
            />
          </div>
        ) : null,
        <div
          key={page.id}
          className="absolute inset-0"
          style={styles ? styleOf(styles.next) : undefined}
        >
          <PageScene
            page={page}
            compiled={compiled}
            local={sceneLocal}
            content={content}
            presenter={presenter}
            caption={caption}
            width={width}
            height={height}
          />
        </div>,
        nextPage && nextCompiled ? (
          <div
            key={nextPage.id}
            aria-hidden="true"
            className="pointer-events-none invisible absolute inset-0"
          >
            <PageScene
              page={nextPage}
              compiled={nextCompiled}
              local={0}
              content={content}
              presenter={presenter}
              width={width}
              height={stageHeights[index + 1] ?? design.height}
            />
          </div>
        ) : null
      ]}
      <Layers layers={trackLayers} ctx={trackCtx} durationMs={timeline.durationMs} />
    </div>
  )
  // 数字人画在舞台上方（屏幕坐标），可拖动、可折叠；其余轨道节点随舞台缩放。
  // 换页时舞台高度可能变化，数字人随底边移动，拖动的偏移保留
  const avatars =
    scale > 0 &&
    avatarNodes.map((node) => (
      <AvatarOverlay
        key={node.id}
        node={node}
        ctx={trackCtx}
        scale={scale}
        offsetX={offsetX}
        offsetY={offsetY}
        design={stage}
      />
    ))

  return (
    <div className={cn("flex h-full flex-col", className)}>
      <div
        ref={stageRef}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: 舞台可聚焦以接收翻页按键
        tabIndex={0}
        role="application"
        aria-label="分页演示"
        onKeyDown={onKeyDown}
        className="group/stage relative min-h-0 flex-1 overflow-hidden bg-muted/40 outline-none"
      >
        {scale > 0 &&
          !pdfPending &&
          (pdfUrl ? (
            <Document file={pdfUrl} options={PDF_OPTIONS} loading={null}>
              {scene}
            </Document>
          ) : (
            scene
          ))}
        {avatars}
        {controls && (
          <>
            <StageArrow side="prev" disabled={index === 0} onClick={() => goto(index - 1)} />
            <StageArrow
              side="next"
              disabled={index >= timeline.pages.length - 1}
              onClick={() => goto(index + 1)}
            />
          </>
        )}
        {/* 本页与下一页配音在同一数组按地址作 key：翻页后预缓冲的元素成为本页配音，不重新加载 */}
        {[audioUrl, nextAudioUrl === audioUrl ? null : nextAudioUrl].map((url) =>
          url ? (
            // biome-ignore lint/a11y/useMediaCaption: 字幕由 caption 节点按句显示
            <audio
              key={url}
              ref={url === audioUrl ? audioRef : undefined}
              src={url}
              preload="auto"
            />
          ) : null
        )}
      </div>
      {controls && railOpen && (
        <PageRail
          view={view}
          content={content}
          timeline={timeline}
          index={index}
          pdfUrl={pdfUrl}
          pdfPending={pdfPending}
          onSelect={selectPage}
        />
      )}
      {controls && (
        <div className="flex items-center gap-2 border-t px-3 py-2 text-sm">
          <button
            type="button"
            aria-label={clock.playing ? "暂停" : "播放"}
            onClick={() => (clock.playing ? clock.pause() : clock.play())}
            className="rounded-md p-1.5 hover:bg-accent"
          >
            {clock.playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <input
            type="range"
            aria-label="进度"
            min={0}
            max={timeline.durationMs}
            step={100}
            value={clock.t}
            onChange={(e) => clock.seek(Number(e.target.value))}
            className="min-w-0 flex-1 accent-primary"
          />
          <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
            {clockText(clock.t)} / {clockText(timeline.durationMs)} · {index + 1} /{" "}
            {timeline.pages.length}
          </span>
          <button
            type="button"
            aria-label={railOpen ? "收起多页预览" : "多页预览"}
            aria-pressed={railOpen}
            onClick={() => setRailOpen((open) => !open)}
            className={cn("rounded-md p-1.5 hover:bg-accent", railOpen && "bg-accent")}
          >
            <GalleryHorizontal className="size-4" />
          </button>
          {toolbar}
        </div>
      )}
    </div>
  )
}
