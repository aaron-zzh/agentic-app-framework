/**
 * Markdown 读取器：一个 .md 文件（不超过 1 MB）→ 封面 + 按二级标题分页。
 * - 第一个一级标题与其后第一段作封面；没有一级标题时用文件名作封面标题；
 * - 每个二级标题开一页，标题作页标题，其下的段落、列表与三级以下标题作正文；第一个二级标题之前的正文归入「概述」页；
 * - 页内第一张网络图片（http/https）作配图；相对路径的图片跳过并记入导入报告；
 * - 行内格式（粗体、斜体、代码、链接）只保留文字；代码块按原样作正文；
 * - 超过 100 页时截断并记入报告。
 * 不依赖 Markdown 解析库：按行识别标题、列表、图片与段落，够生成演示用。
 *
 * @author AaronZZH & Kiro
 */

import { DECK_MAX_PAGES, type Deck, type DeckPage, type DeckReader, throwIfAborted } from "./types"

const MARKDOWN_MAX_BYTES = 1024 * 1024
const IMAGE = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/
const LIST_ITEM = /^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/

/** 行内格式只保留文字 */
function plain(text: string): string {
  return text
    .replace(IMAGE, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(\*|_)(.+?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim()
}

export function parseMarkdown(source: string, fallbackTitle: string): Deck {
  const warnings: string[] = []
  let cover: { title: string; subtitle: string } | undefined
  let coverNeedsSubtitle = false
  const pages: DeckPage[] = []
  let current: DeckPage | null = null
  let paragraph: string[] = []
  let inFence = false
  let skippedImages = 0

  const page = (): DeckPage => {
    if (!current) {
      current = { title: "概述", texts: [] }
      pages.push(current)
    }
    return current
  }
  const flush = () => {
    const text = plain(paragraph.join(" "))
    paragraph = []
    if (!text) return
    if (coverNeedsSubtitle && cover && !current) {
      cover.subtitle = text
      coverNeedsSubtitle = false
      return
    }
    page().texts.push({ text })
  }
  const collectImages = (line: string) => {
    for (const match of line.matchAll(IMAGE)) {
      const url = match[1] ?? ""
      if (/^https?:\/\//i.test(url)) {
        const target = page()
        target.imageUrl ??= url
      } else {
        skippedImages += 1
      }
    }
  }

  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*(```|~~~)/.test(raw)) {
      flush()
      inFence = !inFence
      continue
    }
    if (inFence) {
      if (raw.trim()) page().texts.push({ text: raw.trimEnd() })
      continue
    }
    const heading = HEADING.exec(raw)
    if (heading) {
      flush()
      const level = heading[1]?.length ?? 1
      const text = plain(heading[2] ?? "")
      if (level === 1 && !cover && pages.length === 0) {
        cover = { title: text || fallbackTitle, subtitle: "" }
        coverNeedsSubtitle = true
      } else if (level <= 2) {
        coverNeedsSubtitle = false
        current = { title: text, texts: [] }
        pages.push(current)
      } else if (text) {
        page().texts.push({ text })
      }
      continue
    }
    collectImages(raw)
    const item = LIST_ITEM.exec(raw)
    if (item) {
      flush()
      coverNeedsSubtitle = false
      const text = plain(item[2] ?? "")
      if (text) page().texts.push({ text, level: Math.floor((item[1]?.length ?? 0) / 2) + 1 })
      continue
    }
    if (!raw.trim()) {
      flush()
      continue
    }
    paragraph.push(raw.trim())
  }
  flush()

  const nonEmpty = pages.filter((item) => item.texts.length > 0 || item.imageUrl || item.title)
  if (nonEmpty.length > DECK_MAX_PAGES) {
    warnings.push(`超过 ${DECK_MAX_PAGES} 页，只导入前 ${DECK_MAX_PAGES} 页`)
  }
  if (skippedImages > 0)
    warnings.push(`跳过了 ${skippedImages} 张相对路径的图片（只支持网络图片地址）`)
  const kept = nonEmpty.slice(0, DECK_MAX_PAGES)
  return {
    title: cover?.title || fallbackTitle,
    cover: cover ?? { title: fallbackTitle, subtitle: "" },
    pages: kept,
    chapters: [],
    textlessPages: [],
    warnings
  }
}

export const markdownDeckReader: DeckReader = {
  format: "markdown",
  label: "Markdown",
  accept: [".md", ".markdown", "text/markdown"],
  maxBytes: MARKDOWN_MAX_BYTES,
  maxFiles: 1,
  async read(files, signal, onProgress) {
    const file = files[0]
    if (!file) throw new Error("没有选择 Markdown 文件")
    if (file.size > MARKDOWN_MAX_BYTES) throw new Error("文件超过 1 MB")
    onProgress(0, 1)
    const text = await file.text()
    throwIfAborted(signal)
    const deck = parseMarkdown(text, file.name.replace(/\.(md|markdown)$/i, "") || "未命名演示")
    if (deck.pages.length === 0 && !deck.cover?.subtitle)
      throw new Error("文件里没有可生成页面的内容")
    onProgress(1, 1)
    return deck
  }
}
