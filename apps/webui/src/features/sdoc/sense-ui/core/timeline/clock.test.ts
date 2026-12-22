import { describe, expect, it, vi } from "vitest"
import { type FrameScheduler, frameToMs, msToFrame, snapToFrame, TimelineClock } from "./clock"

/** 假调度器：不自动推进，测试里直接调用 tick */
const idleScheduler: FrameScheduler = { request: () => 1, cancel: () => undefined }

function clockOf(durationMs: number) {
  return new TimelineClock(durationMs, idleScheduler)
}

describe("TimelineClock", () => {
  it("Given 播放中 When 推进 Then 时间前进并在末尾停住", () => {
    const clock = clockOf(1000)
    clock.play()
    clock.tick(400)
    expect(clock.getTime()).toBe(400)
    clock.tick(800)
    expect(clock.getTime()).toBe(1000)
    expect(clock.playing).toBe(false)
  })

  it("Given 停在末尾 When 播放 Then 从头开始", () => {
    const clock = clockOf(1000)
    clock.seek(1000)
    clock.play()
    expect(clock.getTime()).toBe(0)
    expect(clock.playing).toBe(true)
  })

  it("Given 跳转超出范围 When seek Then 截到全片内", () => {
    const clock = clockOf(1000)
    clock.seek(-5)
    expect(clock.getTime()).toBe(0)
    clock.seek(5000)
    expect(clock.getTime()).toBe(1000)
  })

  it("Given playUntil When 到达结束时刻 Then 停在该时刻", () => {
    const clock = clockOf(10_000)
    clock.seek(2000)
    clock.playUntil(3000)
    clock.tick(600)
    expect(clock.playing).toBe(true)
    clock.tick(600)
    expect(clock.getTime()).toBe(3000)
    expect(clock.playing).toBe(false)
  })

  it("Given playUntil 中 When 校正 Then 不取消停止点；跳转则取消", () => {
    const clock = clockOf(10_000)
    clock.playUntil(1000)
    clock.correct(500)
    clock.tick(600)
    expect(clock.getTime()).toBe(1000)
    expect(clock.playing).toBe(false)

    clock.seek(0)
    clock.playUntil(1000)
    clock.seek(200)
    clock.tick(2000)
    expect(clock.getTime()).toBe(2200)
  })

  it("Given 选区循环 When 播放越过选区结尾 Then 回到选区开头", () => {
    const clock = clockOf(10_000)
    clock.setRange({ startMs: 3000, endMs: 1000 })
    expect(clock.getSnapshot().range).toEqual({ startMs: 1000, endMs: 3000 })
    clock.setLooping(true)
    clock.play()
    expect(clock.getTime()).toBe(1000)
    clock.tick(2500)
    expect(clock.getTime()).toBe(1000)
    expect(clock.playing).toBe(true)
  })

  it("Given 没有选区 When 开启循环 Then 保持关闭；清除选区时循环一并关闭", () => {
    const clock = clockOf(10_000)
    clock.setLooping(true)
    expect(clock.getSnapshot().looping).toBe(false)
    clock.setRange({ startMs: 0, endMs: 500 })
    clock.setLooping(true)
    clock.setRange(null)
    expect(clock.getSnapshot()).toMatchObject({ range: null, looping: false })
  })

  it("Given 订阅者 When 时间不变的操作 Then 不通知；变化时通知", () => {
    const clock = clockOf(1000)
    const listener = vi.fn()
    const unsubscribe = clock.subscribe(listener)
    clock.seek(0)
    expect(listener).not.toHaveBeenCalled()
    clock.seek(100)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    clock.seek(200)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it("Given 时长缩短 When setDuration Then 当前时间与选区截到新时长", () => {
    const clock = clockOf(10_000)
    clock.seek(8000)
    clock.setRange({ startMs: 5000, endMs: 9000 })
    clock.setDuration(6000)
    expect(clock.getTime()).toBe(6000)
    expect(clock.getSnapshot().range).toEqual({ startMs: 5000, endMs: 6000 })
  })

  it("Given 调度器 When 播放 Then 逐帧按时间戳差推进", () => {
    const callbacks: ((now: number) => void)[] = []
    const scheduler: FrameScheduler = {
      request: (callback) => callbacks.push(callback),
      cancel: () => undefined
    }
    const clock = new TimelineClock(1000, scheduler)
    clock.play()
    callbacks.shift()?.(100)
    callbacks.shift()?.(350)
    expect(clock.getTime()).toBe(250)
  })
})

describe("帧取整", () => {
  it("Given 30 帧每秒 When 换算 Then 按帧边界取整", () => {
    expect(msToFrame(1000, 30)).toBe(30)
    expect(msToFrame(33, 30)).toBe(0)
    expect(msToFrame(34, 30)).toBe(1)
    expect(frameToMs(15, 30)).toBe(500)
    expect(snapToFrame(1010, 30)).toBeCloseTo(1000)
  })
})
