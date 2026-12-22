import { describe, expect, it } from "vitest"
import { formatClock, formatSeconds, formatTick, parseClock } from "./format"

describe("formatClock", () => {
  it("Given 毫秒 When 格式化 Then 为分:秒.十分之一秒", () => {
    expect(formatClock(0)).toBe("0:00.0")
    expect(formatClock(12_345)).toBe("0:12.3")
    expect(formatClock(245_000)).toBe("4:05.0")
    expect(formatClock(-10)).toBe("0:00.0")
  })
})

describe("formatTick", () => {
  it("Given 刻度间隔 When 格式化 Then 整秒间隔不带小数", () => {
    expect(formatTick(5000, 1000)).toBe("0:05")
    expect(formatTick(65_000, 5000)).toBe("1:05")
    expect(formatTick(500, 100)).toBe("0:00.5")
  })
})

describe("formatSeconds", () => {
  it("Given 毫秒 When 格式化 Then 保留一位小数", () => {
    expect(formatSeconds(40_230)).toBe("40.2")
    expect(formatSeconds(500)).toBe("0.5")
  })
})

describe("parseClock", () => {
  it("Given 各种写法 When 解析 Then 得到毫秒", () => {
    expect(parseClock("1:05")).toBe(65_000)
    expect(parseClock(" 1:05.5 ")).toBe(65_500)
    expect(parseClock("65")).toBe(65_000)
    expect(parseClock("12.3")).toBe(12_300)
  })

  it("Given 不合法的输入 When 解析 Then 为 null", () => {
    expect(parseClock("")).toBeNull()
    expect(parseClock("1:75")).toBeNull()
    expect(parseClock("abc")).toBeNull()
    expect(parseClock("-1")).toBeNull()
  })
})
