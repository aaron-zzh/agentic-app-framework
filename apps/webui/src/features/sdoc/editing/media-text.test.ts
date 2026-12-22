import { describe, expect, it } from "vitest"
import { TRANSCRIPT_INSTRUCTION_MAX } from "../runtime/resolvers"
import { pagesLabel, rewriteCueInstruction } from "./media-text"

describe("pagesLabel", () => {
  it("Given 页范围 When 说明 Then 单页写页号、多页写页数、未指定为全部页", () => {
    expect(pagesLabel(undefined)).toBe("全部页")
    expect(pagesLabel([2])).toBe("第 3 页")
    expect(pagesLabel([0, 1, 4])).toBe("3 页")
  })
})

describe("rewriteCueInstruction", () => {
  it("Given 句子与要求 When 生成 Then 引用该句并限定其余不改", () => {
    expect(rewriteCueInstruction(2, "智能体是程序。", " 更口语 ")).toBe(
      "只改写第 2 句：「智能体是程序。」，其余句子一字不改。要求：更口语"
    )
    expect(rewriteCueInstruction(1, "你好。", "")).toBe(
      "只改写第 1 句：「你好。」，其余句子一字不改。"
    )
  })

  it("Given 很长的句子 When 生成 Then 截短引文且不超过 500 字", () => {
    const text = "长".repeat(800)
    const instruction = rewriteCueInstruction(1, text, "补一个例子")
    expect(instruction.length).toBeLessThanOrEqual(TRANSCRIPT_INSTRUCTION_MAX)
    expect(instruction).toContain("…」")
    expect(instruction.endsWith("要求：补一个例子")).toBe(true)
  })
})
