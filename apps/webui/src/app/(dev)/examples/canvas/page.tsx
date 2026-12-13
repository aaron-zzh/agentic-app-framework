/**
 * 无限画布示例页——tldraw 基础用法
 * 路由：/examples/canvas
 * 演示：无限缩放平移、绘制工具、选择与变换
 */

"use client"

import { Tldraw } from "tldraw"
import "tldraw/tldraw.css"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"

export default function CanvasExamplePage() {
  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col">
      <div className="space-y-1 px-6 py-4">
        <TypographyH1>无限画布</TypographyH1>
        <TypographyMuted>tldraw：无限缩放平移，支持形状、箭头、文本与自由画笔。</TypographyMuted>
      </div>
      <div className="relative min-h-0 flex-1 border-t">
        <Tldraw />
      </div>
    </div>
  )
}
