/**
 * 分页多页预览 sense.paged-player 的页轨道（AAF-145 12-20 修订：由播放器按需懒加载；修订三：嵌入舞台下方或盖在舞台底部的浮层，见 rail-mode.ts）：
 * 卡片轨道（sense.carousel-cards），封面为页缩略图（按浏览时的舞台尺寸排版后缩小；PDF 页按缩略图像素直接画），
 * 卡片带页号、页标题与本页时长；点卡片回调 onSelect，左右键逐张、Home / End 到两端，可用鼠标甩动；只在换页时重画。
 * 头部：左为显示方式「浮层 / 嵌入」切换，正中为翻页（上一页 / 当前页/总页 / 下一页），右为关闭。
 * 缩略图中的 PDF 页须在 <Document> 之内，与舞台各自加载同一文件。须在浏览器中加载（react-pdf 依赖 DOM），宿主负责只在客户端挂载。
 *
 * @example
 * <PageRail view={view} content={content} timeline={timeline} index={2} onSelect={seekPage}
 *   mode="embed" onModeChange={setMode} onClose={closeRail} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft, ChevronRight, X } from "lucide-react"
import { memo } from "react"
import { Document } from "react-pdf"
import { cn } from "../core/cn"
import {
  type ContentLayer,
  pdfDataSchema,
  pdfPageSize,
  unitData
} from "../core/model/content.schema"
import type { Page, PagedView } from "../core/model/paged-view.schema"
import { type PagedTimeline, pageTitleOf } from "../core/timeline/paged-timeline"
import { type CarouselCard, CarouselCards } from "../widgets/carousel-cards"
import {
  frameStyle,
  ImageBackground,
  type NodeContext,
  PageNodeBody,
  PDF_LETTERBOX,
  PdfPageNode,
  useAssetUrl
} from "./paged-nodes"
import { clockText, fitLayers, PDF_OPTIONS, pdfUnitOf, stageHeightOf } from "./paged-player"
import { RAIL_HEADER_BUTTON, RailModeToggle } from "./rail-controls"
import type { RailMode } from "./rail-mode"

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

export interface PageRailProps {
  view: PagedView
  content: ContentLayer
  timeline: PagedTimeline
  /** 当前页（高亮并转到正中） */
  index: number
  /** 点卡片或头部翻页：页序从 0；须保持引用稳定，轨道才不随每帧重画 */
  onSelect: (index: number) => void
  /** 显示方式（浮层 / 嵌入） */
  mode: RailMode
  /** 切换显示方式；须保持引用稳定 */
  onModeChange: (mode: RailMode) => void
  /** 关闭多页预览；须保持引用稳定 */
  onClose: () => void
  className?: string
}

/** 头部：左为显示方式切换，正中为翻页（上一页 / 当前页/总页 / 下一页），右为关闭 */
function RailHeader({
  index,
  total,
  mode,
  onSelect,
  onModeChange,
  onClose
}: {
  index: number
  total: number
  mode: RailMode
  onSelect: (index: number) => void
  onModeChange: (mode: RailMode) => void
  onClose: () => void
}) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3">
      <RailModeToggle mode={mode} onChange={onModeChange} label="多页预览显示方式" />
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="上一页"
          disabled={index <= 0}
          onClick={() => onSelect(index - 1)}
          className={RAIL_HEADER_BUTTON}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </button>
        <span aria-live="polite" className="min-w-14 text-center text-xs tabular-nums">
          {index + 1}
          <span aria-hidden="true"> / </span>
          <span className="sr-only">共</span>
          {total}
        </span>
        <button
          type="button"
          aria-label="下一页"
          disabled={index >= total - 1}
          onClick={() => onSelect(index + 1)}
          className={RAIL_HEADER_BUTTON}
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </button>
      </div>
      <button
        type="button"
        aria-label="关闭多页预览"
        onClick={onClose}
        className={cn(RAIL_HEADER_BUTTON, "justify-self-end")}
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  )
}

export const PageRail = memo(function PageRail({
  view,
  content,
  timeline,
  index,
  onSelect,
  mode,
  onModeChange,
  onClose,
  className
}: PageRailProps) {
  const pdf = unitData(content, pdfUnitOf(view), pdfDataSchema)
  const pdfUrl = useAssetUrl(pdf?.asset)
  // 平台文件 PDF 经鉴权异步取地址；取到前不画缩略图（<Page> 必须在 <Document> 内）
  const pdfPending = Boolean(pdf?.asset) && !pdfUrl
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
      header={
        <RailHeader
          index={index}
          total={view.pages.length}
          mode={mode}
          onSelect={onSelect}
          onModeChange={onModeChange}
          onClose={onClose}
        />
      }
      cardWidth={THUMB.w}
      aspect={THUMB.w / THUMB.h}
    />
  )
  return (
    <div className={className}>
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

export default PageRail
