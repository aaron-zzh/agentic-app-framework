/**
 * 图片读取器：多张图片 → 一张一页，作整页背景，按文件名自然排序（图2 在 图10 前）；不超过 100 张，单张不超过 10 MB。
 *
 * @author AaronZZH & Kiro
 */

import { DECK_MAX_PAGES, type DeckPage, type DeckReader, throwIfAborted } from "./types"

const IMAGE_MAX_BYTES = 10 * 1024 * 1024

export const imageDeckReader: DeckReader = {
  format: "image",
  label: "图片",
  accept: ["image/png", "image/jpeg", "image/webp"],
  maxBytes: IMAGE_MAX_BYTES,
  maxFiles: DECK_MAX_PAGES,
  async read(files, signal, onProgress) {
    if (files.length === 0) throw new Error("没有选择图片")
    const sorted = [...files].sort((a, b) =>
      a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" })
    )
    const pages: DeckPage[] = []
    onProgress(0, sorted.length)
    for (const [i, file] of sorted.entries()) {
      throwIfAborted(signal)
      let size: { width: number; height: number }
      try {
        const bitmap = await createImageBitmap(file)
        size = { width: bitmap.width, height: bitmap.height }
        bitmap.close()
      } catch {
        throw new Error(`${file.name} 无法读取，可能不是有效的图片`)
      }
      pages.push({ texts: [], background: { kind: "image", file, size } })
      onProgress(i + 1, sorted.length)
    }
    const first = sorted[0]
    return {
      title:
        sorted.length === 1 && first
          ? first.name.replace(/\.[^.]+$/, "")
          : `图片演示（${sorted.length} 张）`,
      firstSize: pages[0]?.background?.kind === "image" ? pages[0].background.size : undefined,
      pages,
      chapters: [],
      textlessPages: [],
      warnings: []
    }
  }
}
