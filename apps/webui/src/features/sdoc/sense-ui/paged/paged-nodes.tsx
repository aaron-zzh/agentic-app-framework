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
  pdfDataSchema,
  pdfPageSize,
  textDataSchema,
  unitData
} from "../core/model/content.schema"
import type { Frame, NodeStyle, PageNode } from "../core/model/paged-view.schema"
import { useSenseUi } from "../core/provider"
import { cueWords } from "../core/timeline/paged-timeline"
import { LightboxGrid, type LightboxImage } from "../widgets/lightbox-grid"
import { RainGlass } from "../widgets/rain-glass"
import { rainGlassPropsSchema } from "../widgets/rain-glass.schema"
import { ThreeScene } from "../widgets/three-scene"
import { threeScenePropsSchema } from "../widgets/three-scene.schema"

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
            // biome-ignore lint/suspicious/noArrayIndexKey: 段落按位置渲染
            <p key={i} style={{ paddingLeft: (paragraph.level ?? 0) * 32 }} className="mb-3">
              {paragraph.text}
            </p>
          ))}
    </div>
  )
}

/** 按素材引用异步取地址（经宿主 loadAsset） */
export function useAssetUrl(ref: { source: string; id: string } | undefined) {
  const { loadAsset } = useSenseUi()
  const [url, setUrl] = useState<string | null>(null)
  const key = ref ? `${ref.source}:${ref.id}` : ""
  // biome-ignore lint/correctness/useExhaustiveDependencies: 按素材键重新读取
  useEffect(() => {
    let alive = true
    setUrl(null)
    if (ref) void loadAsset(ref).then((next) => alive && setUrl(next))
    return () => {
      alive = false
    }
  }, [key, loadAsset])
  return url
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

function CaptionWords({ cue, local }: { cue: CaptionCue; local: number }) {
  return (
    <>
      {cueWords(cue).map((word, i) => {
        // 只按时间求值：念到的字由暗变亮并轻轻上浮，未念到的保持半透明
        const p = Math.min(Math.max((local - word.startMs) / WORD_RISE_MS, 0), 1)
        const eased = 1 - (1 - p) ** 3
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: 同一句的字词顺序固定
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

/** 数字人：圆形头像，静态显示，不随字幕做动效（录制时由后端叠加数字人视频） */
export function AvatarNode({ ctx }: { node: PageNode; ctx: NodeContext }) {
  const name = ctx.presenter?.name ?? "数字人"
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
      sources.map(async (item) => {
        const src = await loadAsset(item.asset)
        if (!src) return null
        // 先读原始尺寸：打开查看时不等加载即可算好位置
        const size = await new Promise<{ width: number; height: number } | null>((resolve) => {
          const probe = new Image()
          probe.onload = () => resolve({ width: probe.naturalWidth, height: probe.naturalHeight })
          probe.onerror = () => resolve(null)
          probe.src = src
        })
        return size ? { src, alt: item.alt, caption: item.alt || undefined, ...size } : null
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
