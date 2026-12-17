/**
 * 在线演示首页（视图种类 presentation-home，应用文档「在线演示」的默认视图，地址 /sdoc/presentation）：
 * - 新建：导入文件（PDF、图片或 Markdown，打开导入插件的对话框）；空白新建、从模板新建暂为开发中，点击在画板打开「开发中」文档；
 * - 我的演示：最近分区中类型为演示（t-presentation，含子类型）的文档，按后端最近打开排序，点卡片以分页视图打开。
 * 演示列表经 TanStack Query 读取（完整文档，卡片要读页数），按分区、类型短码与字段集缓存。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { FilePlus, FileUp, LayoutTemplate, Presentation } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"
import { COMING_SOON_DOC_UID } from "../data/coming-soon"
import type { SdocDocSummary } from "../data/fixtures"
import { useSdocDocs } from "../data/queries"
import { SDOC_TYPE_CODES } from "../runtime/doc-types"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import type { ViewRenderProps } from "../runtime/view-registry"
import { useOpenDoc } from "../workspace/use-open-doc"
import { AppHome, AppHomeSection, CreateCard, CreateCards } from "./app-home"

/** 演示的页数：分页视图的页数，读不到时为空 */
function pageCount(doc: SdocDocSummary): number | null {
  const pages = (doc.layouts?.paged as { pages?: unknown[] } | undefined)?.pages
  return Array.isArray(pages) ? pages.length : null
}

function dateText(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? "" : `${date.getMonth() + 1} 月 ${date.getDate()} 日`
}

function PresentationCard({ doc, onOpen }: { doc: SdocDocSummary; onOpen: () => void }) {
  const pages = pageCount(doc)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex flex-col overflow-hidden rounded-xl border bg-card text-left transition-shadow hover:shadow-md"
    >
      <div className="flex aspect-[16/9] items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
        <Presentation className="size-10 text-white/70 transition-transform group-hover:scale-110" />
      </div>
      <div className="space-y-1 p-3">
        <span className="block truncate font-medium text-sm">{doc.title}</span>
        <span className="line-clamp-2 block text-muted-foreground text-xs">{doc.summary}</span>
        <span className="block text-muted-foreground text-xs tabular-nums">
          {[pages !== null ? `${pages} 页` : null, dateText(doc.updatedAt)]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </div>
    </button>
  )
}

export function PresentationHomeView({ doc }: ViewRenderProps) {
  const { commands } = useSdocRuntime()
  const openDoc = useOpenDoc()
  const { data: docs, isLoading } = useSdocDocs({
    section: "recent",
    type: SDOC_TYPE_CODES.presentation,
    // 卡片显示页数，要读视图层 layouts.paged，取完整文档
    full: true
  })
  const presentations = docs ?? []

  return (
    <AppHome title={doc.title} summary={doc.summary}>
      <AppHomeSection title="新建演示">
        <CreateCards>
          <CreateCard
            icon={<FileUp />}
            title="导入文件"
            description="PDF、图片或 Markdown 生成演示，可配讲稿、配音与数字人"
            onClick={() =>
              commands.dispatch({ target: { kind: "focused" }, type: "presentation.import" })
            }
          />
          <CreateCard
            icon={<FilePlus />}
            title="空白新建"
            description="从一张空白封面开始"
            developing
            onClick={() => openDoc(COMING_SOON_DOC_UID)}
          />
          <CreateCard
            icon={<LayoutTemplate />}
            title="从模板新建"
            description="选一个演示模板开始"
            developing
            onClick={() => openDoc(COMING_SOON_DOC_UID)}
          />
        </CreateCards>
      </AppHomeSection>

      <AppHomeSection title="我的演示" count={presentations.length}>
        {isLoading ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-4">
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="aspect-[4/3] rounded-xl" />
            ))}
          </div>
        ) : presentations.length === 0 ? (
          <p className="text-muted-foreground text-sm">还没有演示，导入一份 PDF 试试</p>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-4">
            {presentations.map((item) => (
              <PresentationCard key={item.uid} doc={item} onOpen={() => openDoc(item.uid)} />
            ))}
          </div>
        )}
      </AppHomeSection>
    </AppHome>
  )
}
