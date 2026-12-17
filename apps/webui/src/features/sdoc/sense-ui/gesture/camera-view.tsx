/**
 * 摄像头画面 sense.camera-view：手势控制开启时显示自己的摄像头画面（左右镜像，像照镜子），
 * 叠画手部关键点与骨架，下方状态标签显示「未检测到手 / 已检测到手」与最近一次手势及画板是否接受。
 * 视频流与状态取自 gestureCamera；关键点每帧经订阅直接画到画布，不触发重渲染。
 * 用在数字人浮层与手势工具自己的浮层中，形状由外层决定（如圆形裁切）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "../core/cn"
import { gestureCamera, type HandPoints, useGestureCamera } from "./gesture-camera"
import { GESTURE_LABELS } from "./gesture-keys"

/** 手部骨架：MediaPipe 21 个关键点的连线 */
const BONES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20]
]

/** 手势反馈显示的时长 */
const FEEDBACK_MS = 1600

function drawHand(
  canvas: HTMLCanvasElement,
  points: HandPoints | null,
  video: HTMLVideoElement | null
) {
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  const { width, height } = canvas.getBoundingClientRect()
  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr)
  if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (!points) return
  // 视频按 cover 铺满并镜像，关键点按同样的缩放、裁切与镜像换算
  const vw = video?.videoWidth || width
  const vh = video?.videoHeight || height
  const scale = Math.max(width / vw, height / vh)
  const offsetX = (width - vw * scale) / 2
  const offsetY = (height - vh * scale) / 2
  const at = (i: number) => {
    const point = points[i]
    return point
      ? { x: offsetX + (1 - point.x) * vw * scale, y: offsetY + point.y * vh * scale }
      : null
  }
  ctx.lineWidth = 2
  ctx.strokeStyle = "rgba(255,255,255,0.85)"
  for (const [a, b] of BONES) {
    const p = at(a)
    const q = at(b)
    if (!p || !q) continue
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    ctx.lineTo(q.x, q.y)
    ctx.stroke()
  }
  ctx.fillStyle = "#22d3ee"
  for (let i = 0; i < points.length; i++) {
    const p = at(i)
    if (!p) continue
    ctx.beginPath()
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** 状态标签的文字：最近的手势反馈优先，过时后显示是否检测到手 */
function useStatusText() {
  const camera = useGestureCamera()
  const [, setTick] = useState(0)
  const feedback = camera.feedback
  const fresh = feedback && Date.now() - feedback.at < FEEDBACK_MS
  // 反馈到时后刷新一次，回到「是否检测到手」
  useEffect(() => {
    if (!feedback) return
    const left = FEEDBACK_MS - (Date.now() - feedback.at)
    if (left <= 0) return
    const timer = window.setTimeout(() => setTick((n) => n + 1), left)
    return () => window.clearTimeout(timer)
  }, [feedback])

  if (camera.status === "loading") return { text: "正在加载手势识别…", tone: "muted" as const }
  if (camera.status === "error")
    return { text: camera.error ?? "手势识别不可用", tone: "error" as const }
  if (fresh && feedback) {
    const label = GESTURE_LABELS[feedback.gesture]
    return feedback.accepted
      ? { text: `${label} ✓`, tone: "ok" as const }
      : { text: `${label} · 当前视图不支持`, tone: "muted" as const }
  }
  return camera.hand
    ? { text: "已检测到手", tone: "ok" as const }
    : { text: "未检测到手", tone: "muted" as const }
}

export function CameraView({ className }: { className?: string }) {
  const camera = useGestureCamera()
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const status = useStatusText()

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = camera.stream
    if (camera.stream) void video.play().catch(() => {})
  }, [camera.stream])

  useEffect(
    () =>
      gestureCamera.onLandmarks((points) => {
        const canvas = canvasRef.current
        if (canvas) drawHand(canvas, points, videoRef.current)
      }),
    []
  )

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-black", className)}>
      <video
        ref={videoRef}
        muted
        playsInline
        className="absolute inset-0 h-full w-full -scale-x-100 object-cover"
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <span
        className={cn(
          "absolute bottom-[12%] left-1/2 max-w-[90%] -translate-x-1/2 truncate rounded-full px-2 py-0.5 font-medium text-[11px] backdrop-blur-sm",
          status.tone === "ok" && "bg-emerald-500/80 text-white",
          status.tone === "muted" && "bg-black/55 text-white",
          status.tone === "error" && "bg-destructive/85 text-white"
        )}
      >
        {status.text}
      </span>
    </div>
  )
}
