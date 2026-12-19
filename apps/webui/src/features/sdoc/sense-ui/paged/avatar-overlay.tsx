/**
 * 数字人浮层：视图级轨道上的 avatar 节点在浏览与编辑时画在舞台上方（屏幕坐标），可拖动位置、可折叠到底部。
 * - 初始位置取节点的 frame（设计尺寸坐标），按舞台缩放换算；拖动时限制在舞台内；
 * - 折叠后收成舞台底边的小标签，点一下展开；
 * - 位置与折叠都是画板运行状态，不改文档（见 docs/design/sdoc/presentation.md「配音与数字人」）；
 * - 手势控制开启时圆形里显示自己的摄像头画面（sense.camera-view），关闭后恢复数字人形象；
 * - 编辑模式下本页已配音、数字人视频过期或未生成时，圆形下方显示「重新生成」（提交本页数字人任务，AAF-144）。
 * 逐帧渲染（录制）不画数字人，由后端叠加数字人视频，因此这里不受「只按时间求值」约束。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown, ChevronUp, RefreshCw } from "lucide-react"
import { useRef, useState } from "react"
import type { PageNode } from "../core/model/paged-view.schema"
import { CameraView } from "../gesture/camera-view"
import { useCameraConsumer, useGestureCamera } from "../gesture/gesture-camera"
import { AvatarNode, type NodeContext } from "./paged-nodes"

interface AvatarOverlayProps {
  node: PageNode
  ctx: NodeContext
  /** 舞台缩放与在容器中的偏移（屏幕像素） */
  scale: number
  offsetX: number
  offsetY: number
  design: { width: number; height: number }
}

export function AvatarOverlay({ node, ctx, scale, offsetX, offsetY, design }: AvatarOverlayProps) {
  // 手势控制开启时，圆形里换成自己的摄像头画面，并登记为显示位置（手势工具不再另显示浮层）
  const camera = useGestureCamera()
  const cameraOn = camera.status !== "off"
  useCameraConsumer(cameraOn)
  // 拖动偏移：相对节点 frame；舞台高度变化时 frame 随底边移动，偏移保留
  const [delta, setDelta] = useState({ x: 0, y: 0 })
  const [collapsed, setCollapsed] = useState(false)
  const drag = useRef<{ pointerX: number; pointerY: number; x: number; y: number } | null>(null)
  const name = ctx.presenter?.name ?? "数字人"
  const size = { w: node.frame.w * scale, h: node.frame.h * scale }
  // 编辑模式：已配音且视频过期或未生成时可提交本页数字人任务
  const playback = ctx.avatar
  const regenerate =
    playback?.onRegenerate && playback.voiced && (!playback.data || playback.data.stale)
      ? playback.onRegenerate
      : undefined

  const clamp = (x: number, y: number) => ({
    x: Math.min(Math.max(x, 0), design.width - node.frame.w),
    y: Math.min(Math.max(y, 0), design.height - node.frame.h)
  })
  const pos = clamp(node.frame.x + delta.x, node.frame.y + delta.y)

  if (collapsed) {
    // 折叠：收到舞台底边，保持水平位置
    const centerX = offsetX + (pos.x + node.frame.w / 2) * scale
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        aria-label={`展开${name}`}
        className="absolute z-10 flex items-center gap-1 rounded-t-lg bg-background/90 px-2.5 py-1 text-xs shadow-md"
        style={{
          left: centerX,
          top: offsetY + design.height * scale,
          transform: "translate(-50%, -100%)"
        }}
      >
        <ChevronUp className="size-3.5" />
        {name}
      </button>
    )
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: 可拖动的绝对定位浮层，不是表单分组
    <div
      role="group"
      aria-label={`${name}（可拖动）`}
      className="group/avatar absolute z-10 cursor-grab touch-none active:cursor-grabbing"
      style={{
        left: offsetX + pos.x * scale,
        top: offsetY + pos.y * scale,
        width: size.w,
        height: size.h
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { pointerX: e.clientX, pointerY: e.clientY, x: pos.x, y: pos.y }
      }}
      onPointerMove={(e) => {
        const start = drag.current
        if (!start || scale === 0) return
        const next = clamp(
          start.x + (e.clientX - start.pointerX) / scale,
          start.y + (e.clientY - start.pointerY) / scale
        )
        setDelta({ x: next.x - node.frame.x, y: next.y - node.frame.y })
      }}
      onPointerUp={() => {
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <AvatarNode node={node} ctx={ctx} />
      {cameraOn && <CameraView className="absolute inset-0 rounded-full shadow-2xl" />}
      <button
        type="button"
        aria-label={`折叠${name}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={() => setCollapsed(true)}
        className="absolute -top-1 -right-1 flex size-6 items-center justify-center rounded-full bg-background/90 opacity-0 shadow transition-opacity focus-visible:opacity-100 group-hover/avatar:opacity-100"
      >
        <ChevronDown className="size-3.5" />
      </button>
      {regenerate && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={regenerate}
          className="absolute -bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-background/90 px-2 py-0.5 text-xs shadow"
        >
          <RefreshCw className="size-3" />
          {ctx.avatar?.data ? "重新生成" : "生成"}
        </button>
      )}
    </div>
  )
}
