/**
 * 手势控制模块 sdoc.gesture-control（外壳浮层，全局工具）：收到 shell.gesture 时开关手势识别。
 * - 开启：申请摄像头，加载 MediaPipe 手势识别（sense-ui/gesture/hand-gestures），状态写入 gestureCamera；
 * - 识别到手势：投递 { target: 焦点画板, type: "gesture", payload: { gesture } }；
 *   画板按当前视图定义的 gestures 转成指令，未定义的不接受（见 workspace/BoardFrame）；
 * - 摄像头画面：有数字人浮层登记显示时显示在那里，否则在右下角显示圆形浮层，带关闭按钮；
 * - 关闭或卸载时释放摄像头。画面只在本机处理，不上传；开关状态不持久化。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Hand, X } from "lucide-react"
import { useCallback, useEffect, useRef } from "react"
import { toast } from "sonner"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { CameraView } from "../sense-ui/gesture/camera-view"
import { gestureCamera, useGestureCamera } from "../sense-ui/gesture/gesture-camera"
import type { HandGestureEngine } from "../sense-ui/gesture/hand-gestures"

export const GESTURE_TOGGLE_COMMAND = "shell.gesture"

function errorText(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "没有摄像头权限，请在浏览器地址栏允许使用摄像头"
  }
  if (error instanceof DOMException && error.name === "NotFoundError") return "没有找到摄像头"
  return "手势识别加载失败"
}

export function GestureControl() {
  const { commands } = useSdocRuntime()
  const camera = useGestureCamera()
  const engine = useRef<HandGestureEngine | null>(null)
  /** 每次开启的序号：加载途中被关闭时丢弃加载结果 */
  const session = useRef(0)

  const stop = useCallback(() => {
    session.current += 1
    engine.current?.stop()
    engine.current = null
    gestureCamera.emitLandmarks(null)
    gestureCamera.reset()
  }, [])

  const start = useCallback(async () => {
    const id = ++session.current
    gestureCamera.set({ status: "loading", error: undefined, hand: false, feedback: null })
    try {
      // 识别引擎（含 MediaPipe）按需加载：不开启手势时不进入页面代码
      const { startHandGestures } = await import("../sense-ui/gesture/hand-gestures")
      const started = await startHandGestures({
        onGesture: (gesture) =>
          commands.dispatch({ target: { kind: "focused" }, type: "gesture", payload: { gesture } }),
        onFrame: (points) => {
          gestureCamera.emitLandmarks(points)
          const hand = points !== null
          if (gestureCamera.get().hand !== hand) gestureCamera.set({ hand })
        }
      })
      if (id !== session.current) {
        started.stop()
        return
      }
      engine.current = started
      gestureCamera.set({ status: "on", stream: started.stream })
    } catch (error) {
      if (id !== session.current) return
      const message = errorText(error)
      gestureCamera.set({ status: "error", error: message, stream: null })
      toast.error(message)
    }
  }, [commands])

  useEffect(
    () =>
      commands.subscribe(({ type }) => {
        if (type !== GESTURE_TOGGLE_COMMAND) return
        if (gestureCamera.get().status === "off") void start()
        else stop()
      }),
    [commands, start, stop]
  )
  useEffect(() => stop, [stop])

  if (camera.status === "off" || camera.consumers > 0) return null
  return (
    <div className="fade-in-0 zoom-in-95 fixed right-6 bottom-24 z-40 animate-in duration-200">
      <div className="size-36 overflow-hidden rounded-full shadow-2xl ring-2 ring-background">
        {camera.status === "error" ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-muted p-4 text-center text-[11px] text-muted-foreground">
            <Hand className="size-6" />
            {camera.error}
          </div>
        ) : (
          <CameraView />
        )}
      </div>
      <button
        type="button"
        aria-label="关闭手势控制"
        onClick={stop}
        className="absolute -top-1 -right-1 flex size-7 items-center justify-center rounded-full bg-background shadow-md hover:bg-accent"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
