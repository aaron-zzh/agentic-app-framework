/**
 * 导入读取器登记：按格式取读取器；导入插件文档的 readers 列出启用的格式。
 *
 * @author AaronZZH & Kiro
 */

import { imageDeckReader } from "./image"
import { markdownDeckReader } from "./markdown"
import { pdfDeckReader } from "./pdf"
import type { DeckFormat, DeckReader } from "./types"

export const DECK_READERS: Record<DeckFormat, DeckReader> = {
  pdf: pdfDeckReader,
  image: imageDeckReader,
  markdown: markdownDeckReader
}

function matches(file: File, accepted: string): boolean {
  const type = accepted.toLowerCase()
  if (type.startsWith(".")) return file.name.toLowerCase().endsWith(type)
  if (type.endsWith("/*")) return file.type.toLowerCase().startsWith(type.slice(0, -1))
  return file.type.toLowerCase() === type
}

/** 文件属于哪个读取器；不在启用的格式内时为 null */
export function readerFor(file: File, formats: readonly DeckFormat[]): DeckReader | null {
  for (const format of formats) {
    const reader = DECK_READERS[format]
    if (reader.accept.some((type) => matches(file, type))) return reader
  }
  return null
}
