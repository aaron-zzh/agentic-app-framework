/**
 * 手势识别引擎（MediaPipe Gesture Recognizer，@mediapipe/tasks-vision）：打开前置摄像头，逐帧识别一只手，
 * 输出手势事件与手部关键点。全部在浏览器本机计算，画面不上传。
 * - 静态手势：MediaPipe 内置的 7 种（握拳、张开手掌、食指向上、拇指向上、拇指向下、比 V、比「爱你」），
 *   置信度 ≥ 0.6 且同一手势保持 HOLD_MS 才触发，保持期间只触发一次；
 * - 动态手势：左右挥手。MediaPipe 不识别挥动，按掌心（手腕与四个指根的平均）在 SWIPE_WINDOW_MS 内横向移动
 *   超过画面宽度的 SWIPE_DISTANCE 判定；方向按镜像后的画面（用户自己的左右）；触发后 COOLDOWN_MS 内不再触发任何手势。
 * 运行文件与模型自托管在 public/mediapipe/（见 MEDIAPIPE_BASE）。
 *
 * @example
 * const engine = await startHandGestures({ onGesture: (g) => console.log(g), onFrame: (points) => draw(points) })
 * engine.stop()
 *
 * @author AaronZZH & Kiro
 */

import { FilesetResolver, GestureRecognizer } from "@mediapipe/tasks-vision"
import type { GestureKey } from "./gesture-keys"

/** 运行文件（wasm）与模型所在目录：站点静态文件 */
export const MEDIAPIPE_BASE = "/mediapipe"

/** MediaPipe 内置分类名 → 手势键 */
const CANNED: Record<string, GestureKey> = {
  Closed_Fist: "closed-fist",
  Open_Palm: "open-palm",
  Pointing_Up: "pointing-up",
  Thumb_Up: "thumb-up",
  Thumb_Down: "thumb-down",
  Victory: "victory",
  ILoveYou: "i-love-you"
}

const MIN_SCORE = 0.6
const HOLD_MS = 600
const SWIPE_WINDOW_MS = 400
/** 横向移动占画面宽度的比例 */
const SWIPE_DISTANCE = 0.25
const COOLDOWN_MS = 800
/** 掌心：手腕与食指、中指、无名指、小指的指根 */
const PALM_POINTS = [0, 5, 9, 13, 17]

export interface HandGestureOptions {
  onGesture: (gesture: GestureKey) => void
  /** 每帧的手部关键点（图像归一化坐标，未镜像）；没有手时为 null */
  onFrame?: (points: { x: number; y: number }[] | null) => void
}

export interface HandGestureEngine {
  stream: MediaStream
  stop: () => void
}

/** 手势判定：喂入每帧的掌心位置与静态手势，返回本帧触发的手势（纯逻辑，便于测试） */
export function createGestureTracker() {
  let trail: { t: number; x: number }[] = []
  let held: { gesture: GestureKey; since: number; fired: boolean } | null = null
  let quietUntil = 0

  return (frame: {
    t: number
    palmX: number | null
    canned: GestureKey | null
  }): GestureKey | null => {
    const { t } = frame
    if (frame.palmX === null) {
      trail = []
      held = null
      return null
    }
    if (t < quietUntil) {
      trail = []
      return null
    }
    // 镜像后的横坐标：用户向自己左边挥，画面上向左
    const x = 1 - frame.palmX
    trail.push({ t, x })
    trail = trail.filter((point) => t - point.t <= SWIPE_WINDOW_MS)
    const first = trail[0]
    if (first && Math.abs(x - first.x) >= SWIPE_DISTANCE) {
      trail = []
      held = null
      quietUntil = t + COOLDOWN_MS
      return x < first.x ? "swipe-left" : "swipe-right"
    }
    if (!frame.canned) {
      held = null
      return null
    }
    if (!held || held.gesture !== frame.canned) {
      held = { gesture: frame.canned, since: t, fired: false }
      return null
    }
    if (!held.fired && t - held.since >= HOLD_MS) {
      held.fired = true
      return held.gesture
    }
    return null
  }
}

/** 打开摄像头并开始识别；摄像头权限被拒或加载失败时抛错 */
export async function startHandGestures(options: HandGestureOptions): Promise<HandGestureEngine> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false
  })
  let recognizer: GestureRecognizer | null = null
  try {
    const vision = await FilesetResolver.forVisionTasks(`${MEDIAPIPE_BASE}/wasm`)
    recognizer = await GestureRecognizer.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: `${MEDIAPIPE_BASE}/gesture_recognizer.task`,
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numHands: 1
    })
  } catch (error) {
    for (const track of stream.getTracks()) track.stop()
    throw error
  }

  // 识别用的视频元素不挂到页面上；显示由 CameraView 用同一个流另画
  const video = document.createElement("video")
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  await video.play()

  const track = createGestureTracker()
  let running = true
  let frame = 0
  let lastTime = -1

  const tick = () => {
    if (!running || !recognizer) return
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime
      const now = performance.now()
      const result = recognizer.recognizeForVideo(video, now)
      const hand = result.landmarks[0]
      const top = result.gestures[0]?.[0]
      const canned = top && top.score >= MIN_SCORE ? (CANNED[top.categoryName] ?? null) : null
      const palmX = hand
        ? PALM_POINTS.reduce((sum, i) => sum + (hand[i]?.x ?? 0), 0) / PALM_POINTS.length
        : null
      options.onFrame?.(hand ? hand.map((point) => ({ x: point.x, y: point.y })) : null)
      const gesture = track({ t: now, palmX, canned })
      if (gesture) options.onGesture(gesture)
    }
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)

  return {
    stream,
    stop() {
      running = false
      cancelAnimationFrame(frame)
      video.pause()
      video.srcObject = null
      for (const item of stream.getTracks()) item.stop()
      recognizer?.close()
      recognizer = null
    }
  }
}
