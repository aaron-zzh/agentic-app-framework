/**
 * 剪辑任务提交用到的文字（AAF-145 #14504，纯函数）：页范围说明与「重写这一句」的要求。
 *
 * @example
 * pagesLabel([2]) // "第 3 页"
 * rewriteCueInstruction(2, "智能体是能自主行动的程序。", "更口语")
 *
 * @author AaronZZH & Kiro
 */

import { TRANSCRIPT_INSTRUCTION_MAX } from "../runtime/resolvers"

/** 页范围的说明：「第 3 页」「5 页」「全部页」 */
export function pagesLabel(pages: readonly number[] | undefined): string {
  if (!pages) return "全部页"
  return pages.length === 1 ? `第 ${(pages[0] ?? 0) + 1} 页` : `${pages.length} 页`
}

/**
 * 「重写这一句」的要求（12-20 确认：单页讲稿任务，用要求限定只改这一句）：
 * 「只改写第 2 句：「……」，其余句子一字不改。要求：……」；总长不超过 500 字，超出时截短引文。
 */
export function rewriteCueInstruction(cueNo: number, text: string, extra: string): string {
  const requirement = extra.trim()
  const head = `只改写第 ${cueNo} 句：「`
  const tail = `」，其余句子一字不改。${requirement ? `要求：${requirement}` : ""}`
  const room = TRANSCRIPT_INSTRUCTION_MAX - head.length - tail.length
  const quoted = text.length > room ? `${text.slice(0, Math.max(0, room - 1))}…` : text
  return `${head}${quoted}${tail}`.slice(0, TRANSCRIPT_INSTRUCTION_MAX)
}
