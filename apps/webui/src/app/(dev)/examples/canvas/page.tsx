/**
 * 无限画布示例页——tldraw 基础用法
 * 路由：/examples/canvas
 * 演示：无限缩放平移、绘制工具、选择与变换
 */

"use client"

import { Tldraw } from "tldraw"
import "tldraw/tldraw.css"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"
import { tldrawAssetUrls } from "@/lib/tldraw/asset-urls"

export default function CanvasExamplePage() {
  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col">
      <div className="relative min-h-0 flex-1 border-t">
        <Tldraw assetUrls={tldrawAssetUrls} />
      </div>
    </div>
  )
}
