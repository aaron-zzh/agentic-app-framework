/**
 * PDF 读取器：一个 PDF 文件 → 每页一页，背景为 PDF 原页，带文字与书签章节（读取见 pdf-reader）。
 *
 * @author AaronZZH & Kiro
 */

import { checkPdfFile, openPdf, PDF_MAX_BYTES } from "../pdf-reader"
import { type Deck, type DeckPage, type DeckReader, throwIfAborted } from "./types"

export const pdfDeckReader: DeckReader = {
  format: "pdf",
  label: "PDF",
  accept: [".pdf", "application/pdf"],
  maxBytes: PDF_MAX_BYTES,
  maxFiles: 1,
  async read(files, signal, onProgress) {
    const file = files[0]
    if (!file) throw new Error("没有选择 PDF 文件")
    await checkPdfFile(file)
    const pdf = await openPdf(file)
    try {
      const pages: DeckPage[] = []
      const textlessPages: number[] = []
      onProgress(0, pdf.pageCount)
      for (let n = 1; n <= pdf.pageCount; n++) {
        throwIfAborted(signal)
        const texts = await pdf.readTexts(n)
        if (texts.length === 0) textlessPages.push(n)
        pages.push({
          texts: texts.map((t) => ({ text: t.text })),
          background: { kind: "pdf-page", page: n }
        })
        onProgress(n, pdf.pageCount)
      }
      const deck: Deck = {
        title: file.name.replace(/\.pdf$/i, "") || "未命名演示",
        firstSize: pdf.pageSizes[0],
        pdf: { file, pageCount: pdf.pageCount, pageSizes: pdf.pageSizes },
        pages,
        chapters: pdf.chapters,
        textlessPages,
        warnings: []
      }
      return deck
    } finally {
      pdf.destroy()
    }
  }
}
