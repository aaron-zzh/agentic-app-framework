import { describe, expect, it } from "vitest"
import type { Track } from "./model"
import { collectSnapPoints, snapTime } from "./snap"

describe("snapTime", () => {
  // 每秒 100px：5px 阈值即 50 毫秒
  const px = 100

  it("Given 离整秒 30 毫秒 When 吸附 Then 吸到整秒", () => {
    expect(snapTime(3030, { points: [], gridOriginMs: 0, pxPerSecond: px })).toEqual({
      ms: 3000,
      snapped: true,
      kind: "grid"
    })
  })

  it("Given 网格原点为页开头 When 吸附 Then 按页时长整秒吸", () => {
    expect(snapTime(12_520, { points: [], gridOriginMs: 2500, pxPerSecond: px }).ms).toBe(12_500)
  })

  it("Given 句边界比整秒更近 When 吸附 Then 吸到句边界", () => {
    expect(snapTime(2980, { points: [2990], gridOriginMs: 0, pxPerSecond: px })).toEqual({
      ms: 2990,
      snapped: true,
      kind: "point"
    })
  })

  it("Given 超出阈值 When 吸附 Then 原样返回", () => {
    expect(snapTime(3200, { points: [3500], gridOriginMs: 0, pxPerSecond: px })).toEqual({
      ms: 3200,
      snapped: false,
      kind: null
    })
  })
})

describe("collectSnapPoints", () => {
  const track = (id: string, ranges: [number, number][]): Track => ({
    id,
    label: id,
    icon: "transcript",
    heightPx: 32,
    busy: false,
    error: false,
    clips: ranges.map(([startMs, endMs], i) => ({
      id: `${id}-${i}`,
      startMs,
      endMs,
      page: 0,
      target: { kind: "page", index: 0 },
      ariaLabel: "",
      tone: "solid"
    }))
  })

  it("Given 句子片段 When 收集 Then 只取指定轨道且不晚于给定时刻的起止点", () => {
    const tracks = [
      track("transcript", [
        [0, 1000],
        [1500, 3000],
        [3200, 4000]
      ]),
      track("page", [[0, 9000]])
    ]
    expect(collectSnapPoints(tracks, ["transcript"], 3000)).toEqual([0, 1000, 1500, 3000])
  })
})
