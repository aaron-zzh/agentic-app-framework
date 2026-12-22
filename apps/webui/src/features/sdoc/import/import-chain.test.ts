import { describe, expect, it } from "vitest"
import { importChainOf, isImportChainMode } from "./import-chain"

describe("importChainOf", () => {
  it("Given 逐步审核 When 映射 Then 只串联大纲、不自动通过", () => {
    expect(importChainOf("review")).toEqual({ next: ["OUTLINE"] })
  })

  it("Given 一键生成 When 映射 Then 串联大纲与讲稿并自动通过，不含扣费步骤", () => {
    const chain = importChainOf("auto")
    expect(chain).toEqual({ next: ["OUTLINE", "TRANSCRIPT"], autoApprove: true })
    expect(chain.next).not.toContain("NARRATION")
    expect(chain.next).not.toContain("AVATAR")
  })
})

describe("isImportChainMode", () => {
  it("Given 合法与非法取值 When 判断 Then 只接受 review 与 auto", () => {
    expect(isImportChainMode("review")).toBe(true)
    expect(isImportChainMode("auto")).toBe(true)
    expect(isImportChainMode("all")).toBe(false)
    expect(isImportChainMode(undefined)).toBe(false)
  })
})
