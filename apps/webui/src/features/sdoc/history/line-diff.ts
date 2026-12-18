/**
 * 版本比较的纯函数：把两段文本算成逐行差异（DocumentDiff 结构，hunk 带行号与 3 行上下文），供 DocumentDiffViewer 显示。
 * 算法移植自后端 DocumentLineDiff.java：(m+1)(n+1) 不超过 4,000,000 时用最长公共子序列，否则退化为前后缀比较。
 * 后端 JSONB 存储会改变对象键顺序，比较两个版本前须先用 stableStringify 递归按键排序，避免假差异。
 *
 * @example
 * const diff = lineDiff(stableStringify(baseDoc), stableStringify(targetDoc), { baseVersionId: 2, targetVersionId: 3 })
 *
 * @author AaronZZH & Kiro
 */

import type { DocumentDiff, DocumentDiffHunk, DocumentDiffLine } from "@/lib/types/document"

/** 每处改动前后保留的上下文行数 */
const CONTEXT_LINES = 3

/** 最长公共子序列矩阵的单元格上限，超过时退化为前后缀比较 */
const MAX_MATRIX_CELLS = 4_000_000

type EditType = DocumentDiffLine["type"]

interface Edit {
  type: EditType
  content: string
}

/** 递归按键排序后序列化（2 空格缩进）；数组保持原顺序 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value), null, 2) ?? ""
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return Object.fromEntries(entries.map(([key, item]) => [key, sortKeys(item)]))
  }
  return value
}

function splitLines(content: string): string[] {
  return content.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n")
}

function lcsEdits(base: string[], target: string[]): Edit[] {
  const width = target.length + 1
  // 一维数组存 (m+1)×(n+1) 矩阵：lcs[i][j] 为 base[i..] 与 target[j..] 的最长公共子序列长度
  const lcs = new Uint32Array((base.length + 1) * width)
  for (let oldIndex = base.length - 1; oldIndex >= 0; oldIndex--) {
    for (let newIndex = target.length - 1; newIndex >= 0; newIndex--) {
      lcs[oldIndex * width + newIndex] =
        base[oldIndex] === target[newIndex]
          ? lcs[(oldIndex + 1) * width + newIndex + 1] + 1
          : Math.max(lcs[(oldIndex + 1) * width + newIndex], lcs[oldIndex * width + newIndex + 1])
    }
  }
  const edits: Edit[] = []
  let oldIndex = 0
  let newIndex = 0
  while (oldIndex < base.length && newIndex < target.length) {
    if (base[oldIndex] === target[newIndex]) {
      edits.push({ type: "CONTEXT", content: base[oldIndex] })
      oldIndex++
      newIndex++
    } else if (lcs[(oldIndex + 1) * width + newIndex] >= lcs[oldIndex * width + newIndex + 1]) {
      edits.push({ type: "DELETE", content: base[oldIndex++] })
    } else {
      edits.push({ type: "ADD", content: target[newIndex++] })
    }
  }
  while (oldIndex < base.length) edits.push({ type: "DELETE", content: base[oldIndex++] })
  while (newIndex < target.length) edits.push({ type: "ADD", content: target[newIndex++] })
  return edits
}

function prefixSuffixEdits(base: string[], target: string[]): Edit[] {
  let prefix = 0
  while (prefix < base.length && prefix < target.length && base[prefix] === target[prefix]) {
    prefix++
  }
  let suffix = 0
  while (
    suffix < base.length - prefix &&
    suffix < target.length - prefix &&
    base[base.length - 1 - suffix] === target[target.length - 1 - suffix]
  ) {
    suffix++
  }
  const edits: Edit[] = []
  for (let index = 0; index < prefix; index++) edits.push({ type: "CONTEXT", content: base[index] })
  for (let index = prefix; index < base.length - suffix; index++) {
    edits.push({ type: "DELETE", content: base[index] })
  }
  for (let index = prefix; index < target.length - suffix; index++) {
    edits.push({ type: "ADD", content: target[index] })
  }
  for (let index = suffix; index > 0; index--) {
    edits.push({ type: "CONTEXT", content: base[base.length - index] })
  }
  return edits
}

function toLines(edits: Edit[]): DocumentDiffLine[] {
  let oldLine = 1
  let newLine = 1
  return edits.map((edit) => {
    if (edit.type === "CONTEXT") {
      return { type: "CONTEXT", oldLine: oldLine++, newLine: newLine++, content: edit.content }
    }
    if (edit.type === "DELETE") {
      return { type: "DELETE", oldLine: oldLine++, newLine: null, content: edit.content }
    }
    return { type: "ADD", oldLine: null, newLine: newLine++, content: edit.content }
  })
}

function toHunks(lines: DocumentDiffLine[]): DocumentDiffHunk[] {
  const ranges: { start: number; end: number }[] = []
  lines.forEach((line, index) => {
    if (line.type === "CONTEXT") return
    const start = Math.max(0, index - CONTEXT_LINES)
    const end = Math.min(lines.length, index + CONTEXT_LINES + 1)
    const last = ranges[ranges.length - 1]
    if (last && start <= last.end) last.end = Math.max(last.end, end)
    else ranges.push({ start, end })
  })
  return ranges.map(({ start, end }) => {
    const hunkLines = lines.slice(start, end)
    let oldStart = 1
    let newStart = 1
    for (let index = 0; index < start; index++) {
      if (lines[index].type !== "ADD") oldStart++
      if (lines[index].type !== "DELETE") newStart++
    }
    return {
      oldStart,
      oldCount: hunkLines.filter((line) => line.oldLine !== null).length,
      newStart,
      newCount: hunkLines.filter((line) => line.newLine !== null).length,
      lines: hunkLines
    }
  })
}

/** 两段文本的逐行差异 hunk；完全相同时为空数组 */
export function compareLines(baseContent: string, targetContent: string): DocumentDiffHunk[] {
  const base = splitLines(baseContent)
  const target = splitLines(targetContent)
  const edits =
    (base.length + 1) * (target.length + 1) <= MAX_MATRIX_CELLS
      ? lcsEdits(base, target)
      : prefixSuffixEdits(base, target)
  return toHunks(toLines(edits))
}

/**
 * 两段文本 → DocumentDiff；baseVersionId、targetVersionId 填版本号，documentId 无对应概念时填 0。
 */
export function lineDiff(
  baseContent: string,
  targetContent: string,
  ids: { baseVersionId: number; targetVersionId: number; documentId?: number }
): DocumentDiff {
  return {
    documentId: ids.documentId ?? 0,
    baseVersionId: ids.baseVersionId,
    targetVersionId: ids.targetVersionId,
    hunks: compareLines(baseContent, targetContent)
  }
}
