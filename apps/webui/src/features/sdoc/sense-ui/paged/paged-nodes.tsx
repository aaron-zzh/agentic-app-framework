/**
 * 分页视图的节点组件：pdf-page、text、image、caption、avatar，以及作页背景的 rain-glass、三维场景 three-scene（定义文档见 data/widget-defs.ts）。
 * 都在设计尺寸坐标里画，由舞台整体缩放；画面只取决于传入的局部时间与内容，不自己计时。
 * pdf-page 用 react-pdf 的 Page 画指定页，须在舞台的 <Document> 之内。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { Page as PdfPage } from "react-pdf"
import { cn } from "../core/cn"
import {
  type CaptionCue,
  type ContentLayer,
  headingDataSchema,
  imageDataSchema,
  type NarrationData,
  pdfDataSchema,
  pdfPageSize,
  textDataSchema,
  unitData
} from "../core/model/content.schema"
import type { Frame, NodeStyle, PageNode } from "../core/model/paged-view.schema"
import { useSenseUi } from "../core/provider"
import { type CueWord, cueWords } from "../core/timeline/paged-timeline"
import { LightboxGrid, type LightboxImage } from "../widgets/lightbox-grid"
import { RainGlass } from "../widgets/rain-glass"
import { rainGlassPropsSchema } from "../widgets/rain-glass.schema"
import { ThreeScene } from "../widgets/three-scene"
import { threeScenePropsSchema } from "../widgets/three-scene.schema"
import { avatarSyncAction, avatarVideoTarget } from "./avatar-sync"

/** 演讲者：数字人的名称与形象 */
export interface Presenter {
  name: string
  imageUrl?: string
}

export interface NodeContext {
  content: ContentLayer
  /** 本页局部时间（视图级轨道上为全片时间） */
  local: number
  /** 当前句；没有字幕在播时为 undefined */
  cue?: CaptionCue
  presenter?: Presenter
  /** 字幕拖动（浏览与编辑时由播放器提供；逐帧渲染时不提供，字幕按文档位置画） */
  caption?: CaptionDrag
  /** 本页数字人口型视频的播放状态（AAF-144）；没有时数字人显示静态头像 */
  avatar?: AvatarPlayback
}

/** 数字人口型视频：本页配音单元的 avatar 与画板时钟 */
export interface AvatarPlayback {
  data?: NarrationData["avatar"]
  /** 本页局部时间 */
  pageLocal: number
  playing: boolean
  /** 本页已配音（可生成数字人） */
  voiced: boolean
  /** 编辑模式下提交本页数字人任务；浏览与逐帧渲染时不提供 */
  onRegenerate?: () => void
}

/** 字幕位置的运行状态：相对文档位置的偏移（设计尺寸坐标），不改文档 */
export interface CaptionDrag {
  offset: { x: number; y: number }
  scale: number
  design: { width: number; height: number }
  onMove: (offset: { x: number; y: number }) => void
}

export function frameStyle(frame: Frame): React.CSSProperties {
  return { position: "absolute", left: frame.x, top: frame.y, width: frame.w, height: frame.h }
}

function textStyle(style: NodeStyle | undefined): React.CSSProperties {
  return {
    fontSize: style?.size ?? 48,
    fontWeight: style?.weight ?? (style?.font === "heading" ? 700 : 400),
    color: style?.color,
    textAlign: style?.align ?? "left",
    lineHeight: 1.35
  }
}

/** PDF 页放不满时留边的颜色：深色，不抢页面内容 */
export const PDF_LETTERBOX = "#111318"

/** PDF 的一页，按本页尺寸等比放入框内，居中，留边为深色 */
export function PdfPageNode({
  page,
  frame,
  pageSize
}: {
  page: number
  frame: Frame
  pageSize: { width: number; height: number }
}) {
  const scale = Math.min(frame.w / pageSize.width, frame.h / pageSize.height)
  return (
    <div
      style={{ ...frameStyle(frame), background: PDF_LETTERBOX }}
      className="flex items-center justify-center"
    >
      <PdfPage
        pageNumber={page}
        width={Math.round(pageSize.width * scale)}
        devicePixelRatio={1}
        renderTextLayer={false}
        renderAnnotationLayer={false}
        loading={null}
      />
    </div>
  )
}

function TextNode({ node, ctx }: { node: PageNode; ctx: NodeContext }) {
  const heading = unitData(ctx.content, node.bind, headingDataSchema)
  const text = unitData(ctx.content, node.bind, textDataSchema)
  const style = textStyle(heading ? { font: "heading", ...node.style } : node.style)
  return (
    <div style={style} className="h-full w-full overflow-hidden whitespace-pre-wrap">
      {heading
        ? heading.text
        : text?.paragraphs.map((paragraph, i) => (
            // 段落没有独立 ID，按顺序渲染
            <p key={i} style={{ paddingLeft: (paragraph.level ?? 0) * 32 }} className="mb-3">
              {paragraph.text}
            </p>
          ))}
    </div>
  )
}

/** 已解析的素材地址：按素材键缓存，换页或重挂载时同步取到，不先置空再异步取（避免闪一下空白） */
const resolvedAssetUrls = new Map<string, string>()

/** 按素材引用异步取地址（经宿主 loadAsset）；解析过的同步返回 */
export function useAssetUrl(ref: { source: string; id: string } | undefined) {
  const { loadAsset } = useSenseUi()
  const key = ref ? `${ref.source}:${ref.id}` : ""
  const [state, setState] = useState<{ key: string; url: string | null }>(() => ({
    key,
    url: resolvedAssetUrls.get(key) ?? null
  }))
  // biome-ignore lint/correctness/useExhaustiveDependencies: 按素材键重新读取
  useEffect(() => {
    let alive = true
    const cached = resolvedAssetUrls.get(key)
    if (cached || !ref) {
      setState({ key, url: cached ?? null })
      return
    }
    setState({ key, url: null })
    void loadAsset(ref).then((next) => {
      if (next) resolvedAssetUrls.set(key, next)
      if (alive) setState({ key, url: next })
    })
    return () => {
      alive = false
    }
  }, [key, loadAsset])
  return state.key === key ? state.url : (resolvedAssetUrls.get(key) ?? null)
}

/** 页背景图：等比放入（contain，留深色边）或铺满（cover） */
export function ImageBackground({
  content,
  bind,
  fit
}: {
  content: ContentLayer
  bind: string
  fit: "contain" | "cover"
}) {
  const image = unitData(content, bind, imageDataSchema)
  const url = useAssetUrl(image?.asset)
  return (
    <div
      role="img"
      aria-label={image?.alt ?? ""}
      className="absolute inset-0"
      style={{
        backgroundColor: PDF_LETTERBOX,
        backgroundImage: url ? `url(${JSON.stringify(url)})` : undefined,
        backgroundSize: fit,
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat"
      }}
    />
  )
}

function ImageNode({ node, ctx }: { node: PageNode; ctx: NodeContext }) {
  const image = unitData(ctx.content, node.bind, imageDataSchema)
  const url = useAssetUrl(image?.asset)
  return url ? (
    <div
      role="img"
      aria-label={image?.alt ?? ""}
      className="h-full w-full bg-center bg-contain bg-no-repeat"
      style={{ backgroundImage: `url(${JSON.stringify(url)})`, borderRadius: node.style?.radius }}
    />
  ) : (
    <div className="h-full w-full rounded-lg bg-muted" />
  )
}

/** 字幕文字：白字黑边，无底色 */
const CAPTION_TEXT: React.CSSProperties = {
  color: "#ffffff",
  lineHeight: 1.4,
  WebkitTextStroke: "0.12em #000000",
  paintOrder: "stroke fill",
  textShadow: "0 0 0.08em #000000, 0 0.04em 0.08em rgba(0, 0, 0, 0.8)"
}

/** 字幕里一个字从开始念到完全亮起的时长 */
const WORD_RISE_MS = 180

/**
 * 句中字词的显示时间：有配音返回的字级时间（cue.words，AAF-144）时按它，下标之间的标点并入前一个字；
 * 没有时按字数均分（cueWords）。
 */
function captionTokens(cue: CaptionCue): CueWord[] {
  const words = cue.words
  if (!words || words.length === 0) return cueWords(cue)
  const sorted = [...words].sort((a, b) => a.beginIndex - b.beginIndex)
  const tokens: CueWord[] = []
  let cursor = 0
  for (const word of sorted) {
    const begin = Math.min(Math.max(word.beginIndex, cursor), cue.text.length)
    const end = Math.min(Math.max(word.endIndex, begin), cue.text.length)
    const gap = cue.text.slice(cursor, begin)
    const last = tokens.at(-1)
    if (gap && last) last.text += gap
    const text = (last ? "" : gap) + (end > begin ? cue.text.slice(begin, end) : word.text)
    tokens.push({ text, startMs: word.startMs, endMs: word.endMs })
    cursor = Math.max(cursor, end)
  }
  const rest = cue.text.slice(cursor)
  const last = tokens.at(-1)
  if (rest && last) last.text += rest
  return tokens
}

function CaptionWords({ cue, local }: { cue: CaptionCue; local: number }) {
  return (
    <>
      {captionTokens(cue).map((word, i) => {
        // 只按时间求值：念到的字由暗变亮并轻轻上浮，未念到的保持半透明
        const p = Math.min(Math.max((local - word.startMs) / WORD_RISE_MS, 0), 1)
        const eased = 1 - (1 - p) ** 3
        return (
          <span
            key={i}
            className="inline-block whitespace-pre"
            style={{
              opacity: 0.45 + 0.55 * eased,
              transform: `translateY(${(1 - eased) * 0.12}em)`
            }}
          >
            {word.text}
          </span>
        )
      })}
    </>
  )
}

function CaptionNode({ ctx, node }: { node: PageNode; ctx: NodeContext }) {
  const drag = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null)
  if (!ctx.cue) return null
  const caption = ctx.caption
  const offset = caption?.offset ?? { x: 0, y: 0 }
  // 拖动时限制在舞台内
  const clamp = (x: number, y: number) =>
    caption
      ? {
          x: Math.min(
            Math.max(x, -node.frame.x),
            caption.design.width - node.frame.x - node.frame.w
          ),
          y: Math.min(
            Math.max(y, -node.frame.y),
            caption.design.height - node.frame.y - node.frame.h
          )
        }
      : { x, y }
  return (
    <div
      className={cn(
        "flex h-full w-full items-end justify-center",
        caption && "cursor-grab touch-none active:cursor-grabbing"
      )}
      style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
      onPointerDown={(e) => {
        if (!caption || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { pointerX: e.clientX, pointerY: e.clientY, x: offset.x, y: offset.y }
      }}
      onPointerMove={(e) => {
        const start = drag.current
        if (!start || !caption || caption.scale === 0) return
        caption.onMove(
          clamp(
            start.x + (e.clientX - start.pointerX) / caption.scale,
            start.y + (e.clientY - start.pointerY) / caption.scale
          )
        )
      }}
      onPointerUp={() => {
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <p
        className="px-6 pb-6 text-center font-medium"
        style={{ ...CAPTION_TEXT, fontSize: node.style?.size ?? 40 }}
      >
        <CaptionWords cue={ctx.cue} local={ctx.local} />
      </p>
    </div>
  )
}

type AvatarSegment = NonNullable<NarrationData["avatar"]>["segments"][number]

/** 当前要播的数字人视频段：有视频、未过期且本页时间落在某段内时才有 */
export function activeAvatarSegment(playback: AvatarPlayback | undefined): AvatarSegment | null {
  const data = playback?.data
  if (!data || data.stale) return null
  return (
    data.segments.find(
      (segment) => playback.pageLocal >= segment.startMs && playback.pageLocal < segment.endMs
    ) ?? null
  )
}

/**
 * 一段数字人口型视频：按画板时钟定位（本页时间 − 段开始 − offsetMs，见 avatar-sync.ts），随时钟播放与暂停；静音（声音来自本页配音）。
 * 起播后按时钟重新对齐一次（补偿 play() 的起播延迟）；播放中偏差超过 60 毫秒时微调速度追赶，过大时跳转。
 * 视频地址经宿主素材解析（生成的段为平台文件 sys.file，示例可为外部地址）。
 */
function AvatarVideo({
  segment,
  playback,
  poster
}: {
  segment: AvatarSegment
  playback: AvatarPlayback
  poster?: string
}) {
  const ref = useRef<HTMLVideoElement | null>(null)
  const url = useAssetUrl(segment.video)
  const { targetMs, waiting } = avatarVideoTarget(playback.pageLocal, segment)
  // 最新的目标位置：起播完成（异步）时按此时的时钟对齐
  const targetRef = useRef(targetMs)
  targetRef.current = targetMs

  // 换段、开始或暂停、首帧等待结束时重新定位
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在换段与播放状态变化时定位，逐帧偏差由下一个 effect 校正
  useEffect(() => {
    const video = ref.current
    if (!video || !url) return
    video.playbackRate = 1
    video.currentTime = targetMs / 1000
    if (!playback.playing || waiting) {
      video.pause()
      return
    }
    void video
      .play()
      .then(() => {
        // 起播有延迟（解码、缓冲），期间时钟已前进：按当前时钟再对齐一次
        if (ref.current !== video || video.paused) return
        const action = avatarSyncAction(video.currentTime * 1000, targetRef.current, false)
        if (action.kind === "seek") video.currentTime = action.toMs / 1000
      })
      .catch(() => {})
  }, [url, segment.startMs, playback.playing, waiting])

  // 偏差校正（拖动进度条、卡顿）：以画板时钟为准；暂停时跟随拖动
  useEffect(() => {
    const video = ref.current
    if (!video || !url || video.seeking) return
    const action = avatarSyncAction(
      video.currentTime * 1000,
      targetMs,
      playback.playing && !waiting && !video.paused
    )
    if (action.kind === "seek") {
      video.playbackRate = 1
      video.currentTime = action.toMs / 1000
    } else if (action.kind === "rate" && video.playbackRate !== action.rate) {
      video.playbackRate = action.rate
    }
  }, [url, targetMs, playback.playing, waiting])

  if (!url) return null
  return (
    <video
      ref={ref}
      src={url}
      poster={poster}
      muted
      playsInline
      preload="auto"
      className="absolute inset-0 h-full w-full object-cover"
    />
  )
}

/**
 * 数字人：圆形头像。本页有未过期的口型视频且当前时间落在某段内时按段播放视频（AAF-144），
 * 否则静态显示形象图（录制时由后端叠加同一视频）。
 */
export function AvatarNode({ ctx }: { node: PageNode; ctx: NodeContext }) {
  const name = ctx.presenter?.name ?? "数字人"
  const segment = activeAvatarSegment(ctx.avatar)
  return (
    <div className="relative h-full w-full overflow-hidden rounded-full bg-muted shadow-2xl">
      {ctx.presenter?.imageUrl ? (
        <div
          role="img"
          aria-label={name}
          className="absolute inset-0 bg-center bg-cover"
          style={{ backgroundImage: `url(${JSON.stringify(ctx.presenter.imageUrl)})` }}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-semibold text-6xl text-muted-foreground">
          {name.slice(0, 1)}
        </div>
      )}
      {segment && ctx.avatar && (
        <AvatarVideo
          key={`${segment.video.source}:${segment.video.id}`}
          segment={segment}
          playback={ctx.avatar}
          poster={ctx.presenter?.imageUrl}
        />
      )}
    </div>
  )
}

/**
 * 图集：节点绑定一个 section 单元，取它的 image 子单元，经宿主解析地址并读出原始尺寸后交给灯箱图集（sense.lightbox-grid）。
 * 说明取图片的 alt。
 */
function GalleryNode({ node, ctx }: { node: PageNode; ctx: NodeContext }) {
  const { loadAsset } = useSenseUi()
  const [images, setImages] = useState<LightboxImage[] | null>(null)
  const children = node.bind ? (ctx.content.units[node.bind]?.children ?? []) : []
  const sources = children.flatMap((id) => {
    const image = unitData(ctx.content, id, imageDataSchema)
    return image ? [{ id, asset: image.asset, alt: image.alt ?? "" }] : []
  })
  const key = sources.map((item) => `${item.asset.source}:${item.asset.id}`).join("|")
  // biome-ignore lint/correctness/useExhaustiveDependencies: 按图片列表重新解析
  useEffect(() => {
    let alive = true
    setImages(null)
    void Promise.all(
      sources.map(async (item): Promise<LightboxImage | null> => {
        const src = await loadAsset(item.asset)
        if (!src) return null
        // 先读原始尺寸：打开查看时不等加载即可算好位置
        const size = await new Promise<{ width: number; height: number } | null>((resolve) => {
          const probe = new Image()
          probe.onload = () => resolve({ width: probe.naturalWidth, height: probe.naturalHeight })
          probe.onerror = () => resolve(null)
          probe.src = src
        })
        if (!size) return null
        return { src, alt: item.alt, ...(item.alt ? { caption: item.alt } : {}), ...size }
      })
    ).then(
      (list) => alive && setImages(list.filter((item): item is LightboxImage => item !== null))
    )
    return () => {
      alive = false
    }
  }, [key, loadAsset])
  if (!images) return <div className="h-full w-full rounded-3xl bg-muted/40" />
  return <LightboxGrid images={images} className="h-full" />
}

/** 按组件键取节点实现；未知组件显示占位 */
export function PageNodeBody({ node, ctx }: { node: PageNode; ctx: NodeContext }) {
  switch (node.widget) {
    case "text":
      return <TextNode node={node} ctx={ctx} />
    case "image":
      return <ImageNode node={node} ctx={ctx} />
    case "caption":
      return <CaptionNode node={node} ctx={ctx} />
    case "avatar":
      return <AvatarNode node={node} ctx={ctx} />
    case "rain-glass": {
      const props = rainGlassPropsSchema.safeParse(node.props ?? {})
      return props.success ? <RainGlass {...props.data} /> : null
    }
    case "three-scene": {
      const props = threeScenePropsSchema.safeParse(node.props ?? {})
      return props.success ? <ThreeScene {...props.data} /> : null
    }
    case "lightbox-grid":
      return <GalleryNode node={node} ctx={ctx} />
    case "pdf-page": {
      const pdf = unitData(ctx.content, node.bind, pdfDataSchema)
      const page = typeof node.props?.page === "number" ? node.props.page : 1
      return pdf ? (
        <PdfPageNode
          page={page}
          pageSize={pdfPageSize(pdf, page)}
          frame={{ ...node.frame, x: 0, y: 0 }}
        />
      ) : null
    }
    default:
      return (
        <div className="flex h-full w-full items-center justify-center rounded-lg border-4 border-dashed text-3xl text-muted-foreground">
          暂不支持此内容（{node.widget}）
        </div>
      )
  }
}
