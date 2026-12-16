/**
 * 实时时钟：浏览模式下推进全片时间 t（毫秒）。播放时逐帧前进，到末尾停止；跳转直接设 t。
 * 画面只从这里取时间；逐帧渲染时换成逐帧时钟，播放器不变（见 sense-ui-tech.md「逐帧渲染协议」）。
 * 有配音时由播放器用音频的 currentTime 纠偏（correct）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export interface RealtimeClock {
  t: number
  playing: boolean
  play: () => void
  pause: () => void
  seek: (t: number) => void
  /** 用外部主时钟（如配音音频）校正当前时间，不打断播放 */
  correct: (t: number) => void
}

export function useRealtimeClock(durationMs: number): RealtimeClock {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const tRef = useRef(0)
  tRef.current = t

  useEffect(() => {
    if (!playing) return
    let last: number | null = null
    let frame = 0
    const tick = (now: number) => {
      // 帧间隔只用于推进时钟本身，画面仍只由 t 决定
      const delta = last === null ? 0 : now - last
      last = now
      const next = tRef.current + delta
      if (next >= durationMs) {
        setT(durationMs)
        setPlaying(false)
        return
      }
      setT(next)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, durationMs])

  const play = useCallback(() => {
    if (tRef.current >= durationMs) setT(0)
    setPlaying(true)
  }, [durationMs])
  const pause = useCallback(() => setPlaying(false), [])
  const seek = useCallback(
    (next: number) => setT(Math.min(Math.max(next, 0), durationMs)),
    [durationMs]
  )
  const correct = useCallback((next: number) => {
    tRef.current = next
    setT(next)
  }, [])

  return { t, playing, play, pause, seek, correct }
}
