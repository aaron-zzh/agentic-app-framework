/**
 * 渲染引擎（占位）：画板把文档、视图与模式交给渲染引擎，由它解析 DSL、匹配语义组件并注入属性与内容。
 * props 与 @aaf/sense-ui 的 DocSurface 对齐，AAF-134 交付后只替换实现。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { FileText } from "lucide-react"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import type { SdocDocSummary } from "../data/fixtures"
import type { SdocCommand } from "./command-bus"
import { matchWidget } from "./widget-registry"

export interface RenderEngineProps {
  source: { kind: "version"; doc: SdocDocSummary }
  view: string | null
  mode: "browse" | "edit"
  /** 最近投递到本画板的指令，占位阶段用于展示 */
  lastCommand?: SdocCommand | null
}

export function RenderEngine({ source, view, mode, lastCommand }: RenderEngineProps) {
  const { doc } = source
  const widget = matchWidget(doc.kind)

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileText />
        </EmptyMedia>
        <EmptyTitle>{doc.title}</EmptyTitle>
        <EmptyDescription>
          {doc.summary}
          <br />
          视图 {view ?? "默认"} · 模式 {mode === "edit" ? "编辑" : "浏览"} · 组件{" "}
          {widget?.key ?? "未匹配"}
          <br />
          渲染引擎（DocSurface）接入后在此呈现文档。
          {lastCommand && (
            <>
              <br />
              收到指令 {lastCommand.type}
            </>
          )}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
