/**
 * 时间线时钟（AAF-145 #14502，取代 paged/use-realtime-clock）：外部存储式时钟，毫秒为单位。
 * 播放器、时间线播放头、同步讲稿读同一个实例；时间值存在时钟自身，不进 React 状态或 Zustand，
 * 订阅者经 useSyncExternalStore 取快照（播放时逐帧通知）。
 * - play / pause / seek：播放、暂停、跳转；playUntil 播放到指定时刻停住（「播放本页」「试听本句」）；
 * - correct：用外部主时钟（如配音音频）校正，不打断播放，也不取消 playUntil；
 * - 选区与循环（setRange / setLooping）：播放在选区内循环，播放器与时间线都遵守；
 * - 导出按帧取整见 msToFrame / snapToFrame（界面最小步长 100 毫秒，不显示帧号）。
 * 逐帧推进由可替换的调度器驱动（默认 requestAnimationFrame），单测中注入假调度器。
 *
 * @example
 * const clock = useTimelineClock(timeline.durationMs)
 * const { t, playing } = useClockSnapshot(clock)
 * clock.seek(12_300)
 * clock.playUntil(20_000)
 *
 * @author AaronZZH & Kiro
 */

import { useEffect, useState, useSyncExternalStore } from "react"

/** 一段时间范围（全片时间，毫秒），startMs < endMs */
export interface TimeRange {
  startMs: number
  endMs: number
}

/** 时钟快照：每次变化换新对象，供 useSyncExternalStore 比较 */
export interface ClockSnapshot {
  readonly t: number
  readonly playing: boolean
  /** 选区；没有时为 null */
  readonly range: TimeRange | null
  /** 在选区内循环播放（只在有选区时可为 true） */
  readonly looping: boolean
}

/** 逐帧调度器：request 在下一帧回调（参数为毫秒时间戳），cancel 取消 */
export interface FrameScheduler {
  request: (callback: (now: number) => void) => number
  cancel: (handle: number) => void
}

const browserScheduler: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export class TimelineClock {
  private snapshot: ClockSnapshot = { t: 0, playing: false, range: null, looping: false }
  private durationMs: number
  private stopAtMs: number | null = null
  private readonly listeners = new Set<() => void>()
  private readonly scheduler: FrameScheduler
  private frame: number | null = null
  private lastNow: number | null = null

  constructor(durationMs = 0, scheduler: FrameScheduler = browserScheduler) {
    this.durationMs = Math.max(0, durationMs)
    this.scheduler = scheduler
  }

  /** 订阅变化；返回取消订阅（箭头函数，可直接交给 useSyncExternalStore） */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot = (): ClockSnapshot => this.snapshot

  getTime(): number {
    return this.snapshot.t
  }

  get playing(): boolean {
    return this.snapshot.playing
  }

  getDuration(): number {
    return this.durationMs
  }

  /** 全片时长变化（如改了停顿）：当前时间超出时取末尾，选区截到全片内 */
  setDuration(durationMs: number): void {
    this.durationMs = Math.max(0, durationMs)
    const range = this.snapshot.range
    const clipped =
      range && range.startMs < this.durationMs
        ? { startMs: range.startMs, endMs: Math.min(range.endMs, this.durationMs) }
        : null
    this.update({
      t: Math.min(this.snapshot.t, this.durationMs),
      range: clipped,
      looping: clipped ? this.snapshot.looping : false
    })
  }

  play(): void {
    const { t, range, looping } = this.snapshot
    let start = t
    if (looping && range && (t < range.startMs || t >= range.endMs)) start = range.startMs
    else if (t >= this.durationMs) start = 0
    this.stopAtMs = null
    this.update({ t: start, playing: this.durationMs > 0 })
    this.startFrames()
  }

  /** 从当前时刻播放到 endMs 停住；跳转或暂停即取消 */
  playUntil(endMs: number): void {
    this.play()
    this.stopAtMs = clamp(endMs, 0, this.durationMs)
  }

  pause(): void {
    this.stopAtMs = null
    this.update({ playing: false })
    this.stopFrames()
  }

  seek(t: number): void {
    this.stopAtMs = null
    this.update({ t: clamp(t, 0, this.durationMs) })
  }

  /** 用外部主时钟校正当前时间，不打断播放，不取消 playUntil */
  correct(t: number): void {
    this.update({ t: clamp(t, 0, this.durationMs) })
  }

  /** 设置选区；为 null 时清除选区并关闭循环。起止会排序并截到全片内，长度为 0 时视为清除 */
  setRange(range: TimeRange | null): void {
    if (!range) {
      this.update({ range: null, looping: false })
      return
    }
    const startMs = clamp(Math.min(range.startMs, range.endMs), 0, this.durationMs)
    const endMs = clamp(Math.max(range.startMs, range.endMs), 0, this.durationMs)
    if (endMs <= startMs) {
      this.update({ range: null, looping: false })
      return
    }
    this.update({ range: { startMs, endMs } })
  }

  /** 开关循环；没有选区时不能开启 */
  setLooping(looping: boolean): void {
    this.update({ looping: looping && this.snapshot.range !== null })
  }

  /** 推进 deltaMs（逐帧调用；单测可直接调用） */
  tick(deltaMs: number): void {
    const { t, playing, range, looping } = this.snapshot
    if (!playing) return
    const next = t + Math.max(0, deltaMs)
    if (this.stopAtMs !== null && next >= this.stopAtMs) {
      const stopAt = this.stopAtMs
      this.stopAtMs = null
      this.update({ t: stopAt, playing: false })
      this.stopFrames()
      return
    }
    if (looping && range && next >= range.endMs) {
      this.update({ t: range.startMs })
      return
    }
    if (next >= this.durationMs) {
      this.update({ t: this.durationMs, playing: false })
      this.stopFrames()
      return
    }
    this.update({ t: next })
  }

  /** 停止逐帧推进并暂停（画板卸载时）；订阅者由各自的取消订阅移除 */
  dispose(): void {
    this.stopAtMs = null
    this.stopFrames()
    this.update({ playing: false })
  }

  private update(patch: Partial<ClockSnapshot>): void {
    const current = this.snapshot
    const next: ClockSnapshot = { ...current, ...patch }
    if (
      next.t === current.t &&
      next.playing === current.playing &&
      next.looping === current.looping &&
      sameRange(next.range, current.range)
    ) {
      return
    }
    this.snapshot = next
    for (const listener of this.listeners) listener()
  }

  private startFrames(): void {
    if (this.frame !== null || !this.snapshot.playing) return
    this.lastNow = null
    const step = (now: number) => {
      this.frame = null
      // 帧间隔只用于推进时钟本身，画面仍只由 t 决定
      const delta = this.lastNow === null ? 0 : now - this.lastNow
      this.lastNow = now
      this.tick(delta)
      if (this.snapshot.playing) this.frame = this.scheduler.request(step)
    }
    this.frame = this.scheduler.request(step)
  }

  private stopFrames(): void {
    if (this.frame !== null) this.scheduler.cancel(this.frame)
    this.frame = null
    this.lastNow = null
  }
}

function sameRange(a: TimeRange | null, b: TimeRange | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.startMs === b.startMs && a.endMs === b.endMs
}

/** 毫秒 → 帧序（向下取整；导出逐帧渲染用） */
export function msToFrame(ms: number, fps: number): number {
  return Math.floor((ms * fps) / 1000 + 1e-6)
}

/** 帧序 → 该帧开始的毫秒 */
export function frameToMs(frame: number, fps: number): number {
  return (frame * 1000) / fps
}

/** 毫秒取整到最近的帧边界 */
export function snapToFrame(ms: number, fps: number): number {
  return frameToMs(Math.round((ms * fps) / 1000), fps)
}

/** 订阅时钟快照（播放时逐帧重渲染调用方；只关心播放头的组件应改用 subscribe 直接写 DOM） */
export function useClockSnapshot(clock: TimelineClock): ClockSnapshot {
  return useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot)
}

/** 当前时间（毫秒） */
export function useClockTime(clock: TimelineClock): number {
  return useClockSnapshot(clock).t
}

/**
 * 订阅快照的一部分：selector 须返回原始值或快照中的原对象（如 range），只在结果变化时重渲染。
 * 例：只关心播放状态的按钮不随每帧时间重渲染。
 */
export function useClockSelector<T>(
  clock: TimelineClock,
  selector: (snapshot: ClockSnapshot) => T
): T {
  const read = () => selector(clock.getSnapshot())
  return useSyncExternalStore(clock.subscribe, read, read)
}

/** 组件生命周期内的一个时钟：时长随参数更新，卸载时停止 */
export function useTimelineClock(durationMs: number): TimelineClock {
  const [clock] = useState(() => new TimelineClock(durationMs))
  useEffect(() => {
    clock.setDuration(durationMs)
  }, [clock, durationMs])
  useEffect(() => () => clock.dispose(), [clock])
  return clock
}
