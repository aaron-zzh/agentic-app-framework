import { describe, expect, it } from "vitest"
import {
  clampZoom,
  fitZoom,
  MAX_PX_PER_SECOND,
  MIN_PX_PER_SECOND,
  minorStep,
  scrollAfterZoom,
  tickStep,
  ticksIn,
  visibleRange,
  zoomIn,
  zoomOut
} from "./zoom"

describe("缩放", () => {
  it("Given 超出范围的比例 When 限制 Then 落在 2～400 px/秒", () => {
    expect(clampZoom(1)).toBe(MIN_PX_PER_SECOND)
    expect(clampZoom(1000)).toBe(MAX_PX_PER_SECOND)
    expect(zoomIn(300)).toBe(MAX_PX_PER_SECOND)
    expect(zoomOut(2)).toBe(MIN_PX_PER_SECOND)
    expect(zoomIn(24)).toBeCloseTo(36)
  })

  it("Given 全片 100 秒与 800px When 适合 Then 每秒 8px", () => {
    expect(fitZoom(100_000, 800)).toBe(8)
    expect(fitZoom(0, 800)).toBeGreaterThan(0)
  })

  it("Given 指针位置 When 以指针为中心缩放 Then 指针下的时刻不变", () => {
    const scroll = scrollAfterZoom(200, 100, 10, 20)
    // 缩放前指针下为 (200 + 100) / 10 = 30 秒，缩放后 30 × 20 - 100 = 500
    expect(scroll).toBe(500)
  })

  it("Given 滚动位置 When 求可见范围 Then 按比例换算", () => {
    expect(visibleRange(100, 200, 10)).toEqual({ startMs: 10_000, endMs: 30_000 })
  })
})

describe("刻度", () => {
  it("Given 缩放比例 When 选刻度间隔 Then 取相邻标签至少 64px 的最小值", () => {
    expect(tickStep(400)).toBe(500)
    expect(tickStep(64)).toBe(1000)
    expect(tickStep(24)).toBe(5000)
    expect(tickStep(2)).toBe(60_000)
  })

  it("Given 长刻度 When 求短刻度 Then 为 1/5（30 秒为 10 秒）", () => {
    expect(minorStep(5000)).toBe(1000)
    expect(minorStep(30_000)).toBe(10_000)
  })

  it("Given 范围 When 列出刻度 Then 为间隔的整数倍", () => {
    expect(ticksIn(1500, 5000, 1000)).toEqual([2000, 3000, 4000, 5000])
    expect(ticksIn(0, 0, 1000)).toEqual([0])
  })
})
