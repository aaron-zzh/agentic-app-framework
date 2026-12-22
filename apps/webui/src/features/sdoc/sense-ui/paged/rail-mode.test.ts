import { describe, expect, it } from "vitest"
import { parseRailMode } from "./rail-mode"

describe("多页预览显示方式", () => {
  it("Given 存储值为 overlay When 解析 Then 为浮层", () => {
    expect(parseRailMode("overlay")).toBe("overlay")
  })

  it("Given 存储值为空或不认识 When 解析 Then 默认嵌入", () => {
    expect(parseRailMode(null)).toBe("embed")
    expect(parseRailMode(undefined)).toBe("embed")
    expect(parseRailMode("embed")).toBe("embed")
    expect(parseRailMode("bottom")).toBe("embed")
  })
})
