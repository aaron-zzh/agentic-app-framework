/**
 * 渲染引擎（中间实现）：画板把文档、视图与模式交给渲染引擎，引擎按当前视图种类从视图注册表取渲染器。
 * 编排视图（如 widgets）把文档视图层 layouts[视图键] 交给渲染器，自动投影视图（如 list、source）只用内容层。
 * 视图种类未登记或还没有渲染器时，按种类匹配语义组件并显示占位。
 * 填满画板内容区（相对定位）。props 与 @aaf/sense-ui 的 DocSurface 对齐，AAF-134 交付后只替换实现。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { FileText } from "lucide-react"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import type { SdocDocSummary } from "../data/fixtures"
import { matchWidget } from "../sense-ui/core/registry"
import type { SdocCommand } from "./command-bus"
import { useSdocRuntime } from "./SdocRuntimeProvider"

export interface RenderEngineProps {
  source: { kind: "version"; doc: SdocDocSummary }
  view: string | null
  mode: "browse" | "edit"
  /** 最近投递到本画板的指令，占位阶段用于展示 */
  lastCommand?: SdocCommand | null
}

/**
 * 类型级视图：类型文档的 views 声明了它们时，该类型的全部文档都可切换到这些视图，不必逐份写进 doc.views。
 * 视频视图（AAF-148）播放文档里的视频与导出成片，演示与文档类型声明了它。
 */
const TYPE_LEVEL_VIEWS = ["video"] as const

/**
 * 文档可用的视图：文档注册的视图（doc.views），加上类型声明的类型级视图（插在纯文本、源码之前）
 */
export function viewsOf(doc: SdocDocSummary): string[] {
  const extra = TYPE_LEVEL_VIEWS.filter(
    (view) => doc.type?.views.includes(view) && !doc.views.includes(view)
  )
  if (extra.length === 0) return doc.views
  const tail = doc.views.findIndex((view) => view === "text" || view === "source")
  const at = tail < 0 ? doc.views.length : tail
  return [...doc.views.slice(0, at), ...extra, ...doc.views.slice(at)]
}

/** 打开文档时的视图：文档设置的默认视图，不在注册的视图内时用第一个 */
export function defaultViewOf(doc: SdocDocSummary): string | null {
  const views = viewsOf(doc)
  return doc.defaultView && views.includes(doc.defaultView) ? doc.defaultView : (views[0] ?? null)
}
export function RenderEngine({ source, view, mode, lastCommand }: RenderEngineProps) {
  const { doc } = source
  const { views, widgets } = useSdocRuntime()
  const registration = view ? views.get(view) : undefined
  const View = registration?.component

  if (registration && View) {
    const layout = registration.kind === "arranged" ? doc.layouts?.[registration.key] : undefined
    return <View doc={doc} layout={layout} mode={mode} lastCommand={lastCommand} />
  }

  const widget = matchWidget(widgets, doc.kind)
  return (
    <div className="flex h-full items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileText />
          </EmptyMedia>
          <EmptyTitle>{doc.title}</EmptyTitle>
          <EmptyDescription>
            {doc.summary}
            <br />
            视图 {registration?.label ?? view ?? "默认"} · 模式 {mode === "edit" ? "编辑" : "浏览"}{" "}
            · 组件 {widget?.key ?? "未匹配"}
            <br />
            此视图的渲染器尚未接入（DocSurface）。
            {lastCommand && (
              <>
                <br />
                收到指令 {lastCommand.type}
              </>
            )}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </div>
  )
}
