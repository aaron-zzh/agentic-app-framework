/**
 * 手势控制的共享状态（全局单例，外部存储）：摄像头开关状态、视频流、最近一次手势及画板是否接受；
 * 手部关键点每帧变化，不进状态，经 onLandmarks 订阅直接绘制，避免每帧重渲染。
 * 手势工具写入；摄像头画面组件（CameraView）、数字人浮层与画板读取。不持久化。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useSyncExternalStore } from "react"
import type { GestureKey } from "./gesture-keys"

/** 一只手的关键点（图像归一化坐标，未镜像） */
export type HandPoints = { x: number; y: number }[]

export interface GestureFeedback {
  gesture: GestureKey
  /** 画板是否接受：视图定义里有对应指令 */
  accepted: boolean
  /** 转成的指令；不接受时为空 */
  command?: string
  at: number
}

export interface GestureCameraState {
  status: "off" | "loading" | "on" | "error"
  error?: string
  stream: MediaStream | null
  /** 画面中是否有手 */
  hand: boolean
  feedback: GestureFeedback | null
  /** 正在显示摄像头画面的位置数（如数字人浮层）；为 0 时手势工具自己显示浮层 */
  consumers: number
}

const INITIAL: GestureCameraState = {
  status: "off",
  stream: null,
  hand: false,
  feedback: null,
  consumers: 0
}

let state = INITIAL
const listeners = new Set<() => void>()
const landmarkListeners = new Set<(points: HandPoints | null) => void>()

export const gestureCamera = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  set(patch: Partial<GestureCameraState>) {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  },
  /** 画板处理完一个手势后回报结果，供状态标签显示 */
  feedback(feedback: Omit<GestureFeedback, "at">) {
    gestureCamera.set({ feedback: { ...feedback, at: Date.now() } })
  },
  onLandmarks(listener: (points: HandPoints | null) => void) {
    landmarkListeners.add(listener)
    return () => {
      landmarkListeners.delete(listener)
    }
  },
  emitLandmarks(points: HandPoints | null) {
    for (const listener of landmarkListeners) listener(points)
  },
  reset() {
    state = { ...INITIAL, consumers: state.consumers }
    for (const listener of listeners) listener()
  }
}

export function useGestureCamera(): GestureCameraState {
  return useSyncExternalStore(gestureCamera.subscribe, gestureCamera.get, () => INITIAL)
}

/** 登记一个显示摄像头画面的位置（挂载期间）；active 为 false 时不登记 */
export function useCameraConsumer(active: boolean) {
  useEffect(() => {
    if (!active) return
    gestureCamera.set({ consumers: gestureCamera.get().consumers + 1 })
    return () => gestureCamera.set({ consumers: Math.max(0, gestureCamera.get().consumers - 1) })
  }, [active])
}
