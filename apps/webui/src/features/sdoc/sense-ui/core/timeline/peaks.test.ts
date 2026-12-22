import { describe, expect, it } from "vitest"
import { computePeaks, mixToMono, resamplePeaks } from "./peaks"

describe("computePeaks", () => {
  it("Given 采样 When 按 10 毫秒分桶 Then 每桶取最小与最大值", () => {
    // 采样率 1000：每桶 10 个采样
    const samples = new Float32Array(25)
    samples[3] = 0.5
    samples[7] = -0.25
    samples[12] = -0.75
    samples[24] = 1
    const peaks = computePeaks(samples, 1000, 10)
    expect(peaks.min.length).toBe(3)
    expect(Array.from(peaks.max)).toEqual([0.5, 0, 1])
    expect(Array.from(peaks.min)).toEqual([-0.25, -0.75, 0])
    expect(peaks.durationMs).toBe(25)
  })

  it("Given 空采样 When 分桶 Then 没有桶", () => {
    const peaks = computePeaks(new Float32Array(0), 48_000)
    expect(peaks.min.length).toBe(0)
    expect(peaks.durationMs).toBe(0)
  })
})

describe("mixToMono", () => {
  it("Given 两个声道 When 混合 Then 取平均并按短的长度", () => {
    const mono = mixToMono([new Float32Array([1, 0.5, 0]), new Float32Array([0, 0.5])])
    expect(Array.from(mono)).toEqual([0.5, 0.5])
  })

  it("Given 没有声道 When 混合 Then 为空", () => {
    expect(mixToMono([]).length).toBe(0)
  })
})

describe("resamplePeaks", () => {
  const peaks = {
    bucketMs: 10,
    min: new Float32Array([-0.1, -0.5, -0.2, -0.9]),
    max: new Float32Array([0.2, 0.1, 0.8, 0.3]),
    durationMs: 40
  }

  it("Given 每像素覆盖两个源桶 When 重新分桶 Then 取其中最小与最大", () => {
    const { min, max } = resamplePeaks(peaks, 0, 40, 2)
    expect(Array.from(min)).toEqual([-0.5, -0.9].map(Math.fround))
    expect(Array.from(max)).toEqual([0.2, 0.8].map(Math.fround))
  })

  it("Given 像素多于源桶 When 重新分桶 Then 每像素至少取一个源桶", () => {
    const { max } = resamplePeaks(peaks, 0, 20, 4)
    expect(Array.from(max)).toEqual([0.2, 0.2, 0.1, 0.1].map(Math.fround))
  })

  it("Given 超出音频范围 When 重新分桶 Then 为 0", () => {
    const { min, max } = resamplePeaks(peaks, 100, 120, 2)
    expect(Array.from(min)).toEqual([0, 0])
    expect(Array.from(max)).toEqual([0, 0])
  })
})
