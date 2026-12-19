/**
 * 起草讲稿范围计算 transcriptScope 的单测（AAF-144 #14410）。
 *
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import { type TranscriptPageOption, transcriptScope } from "./TranscriptDraftPopover"

const pages: TranscriptPageOption[] = [
  { index: 0, drafted: true, manual: false },
  { index: 1, drafted: true, manual: true },
  { index: 2, drafted: true, manual: false }
]

describe("transcriptScope", () => {
  it("Given 只选一页手动讲稿 When 计算范围 Then force 重写该页", () => {
    expect(transcriptScope([1], pages)).toEqual({ pages: [1], force: true, skippedManual: 0 })
  })

  it("Given 只选一页 AI 讲稿 When 计算范围 Then 不 force", () => {
    expect(transcriptScope([2], pages)).toEqual({ pages: [2], force: false, skippedManual: 0 })
  })

  it("Given 多页含手动页 When 计算范围 Then 不 force 并统计跳过页", () => {
    expect(transcriptScope([0, 1], pages)).toEqual({
      pages: [0, 1],
      force: false,
      skippedManual: 1
    })
  })

  it("Given 选中全部页 When 计算范围 Then pages 为空表示全部页", () => {
    expect(transcriptScope([2, 0, 1], pages).pages).toBeUndefined()
  })

  it("Given 有页不可起草 When 全选可起草页 Then 显式列出页序", () => {
    const withFixed = [...pages, { index: 3, drafted: false, manual: false }]
    expect(transcriptScope([0, 1, 2, 3], withFixed).pages).toEqual([0, 1, 2])
  })
})
