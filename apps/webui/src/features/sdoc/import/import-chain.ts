/**
 * 导入演示后的串联模式（AAF-144 #14419，见 docs/task/v0.13/AAF-144/course-review-design.md「一键生成视频」）：
 * - 逐步审核（默认）：导入后只生成大纲，老师在审核台确认大纲后起草讲稿，逐页通过后点「生成视频」；
 * - 一键生成：导入后生成大纲（自动确认）并起草讲稿，无风险且不超时的页自动通过；配音与数字人要扣积分，停在审核台等老师确认。
 *
 * @author AaronZZH & Kiro
 */

import type { SdocMediaKind } from "../runtime/resolvers"

export type ImportChainMode = "review" | "auto"

export const IMPORT_CHAIN_MODES: { value: ImportChainMode; label: string; hint: string }[] = [
  {
    value: "review",
    label: "逐步审核",
    hint: "导入后生成大纲；起草讲稿并逐页通过后，点「生成视频」生成配音与数字人并导出"
  },
  {
    value: "auto",
    label: "一键生成",
    hint: "大纲自动确认、起草讲稿，无风险的页自动通过；扣费前停在审核台，确认积分后点「生成视频」"
  }
]

export function isImportChainMode(value: unknown): value is ImportChainMode {
  return value === "review" || value === "auto"
}

/** 模式 → 导入请求的串联字段：逐步审核只串大纲；一键生成串大纲与讲稿并带 autoApprove（不含任何扣费步骤） */
export function importChainOf(mode: ImportChainMode): {
  next: SdocMediaKind[]
  autoApprove?: true
} {
  return mode === "auto"
    ? { next: ["OUTLINE", "TRANSCRIPT"], autoApprove: true }
    : { next: ["OUTLINE"] }
}
