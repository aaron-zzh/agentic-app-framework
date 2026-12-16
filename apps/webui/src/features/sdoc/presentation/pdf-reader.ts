/**
 * PDF 读取器（导入插件，S4 中 PdfDeckReader 的浏览器版）：读页数、第一页尺寸、书签与每页带位置的文字。
 * 不渲染图片：演示播放时由 pdf.js 直接画 PDF 页（见 docs/design/sdoc/presentation.md「演示模板与导入」）。
 * 用 react-pdf 自带的 pdfjs，只在浏览器中按需加载；结果只取决于文件本身，同一文件两次读取得到相同结构。
 *
 * @example
 * await checkPdfFile(file) // 不合法时抛出带说明的错误
 * const pdf = await openPdf(file)
 * const texts = await pdf.readTexts(1)
 * pdf.destroy()
 *
 * @author AaronZZH & Kiro
 */

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist"
import type { TextItem } from "pdfjs-dist/types/src/display/api"

/** 文件上限：浏览器内存所限，低于 S4 的 100 MB；页数上限即分页视图上限 */
export const PDF_MAX_BYTES = 50 * 1024 * 1024
export const PDF_MAX_PAGES = 100
const PDFJS_ASSETS = "https://cdn.jsdelivr.net/npm/pdfjs-dist"

export interface DeckText {
  text: string
  /** 相对页面左上角的位置，0～1 */
  x: number
  y: number
}

export interface DeckChapter {
  title: string
  page: number
}

export interface PdfInfo {
  pageCount: number
  /** 每页尺寸（PDF 点），按页序 */
  pageSizes: { width: number; height: number }[]
  chapters: DeckChapter[]
  readTexts(page: number): Promise<DeckText[]>
  destroy(): void
}

async function loadPdfjs() {
  const { pdfjs } = await import("react-pdf")
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString()
  return pdfjs
}
/** 校验扩展名、大小与文件头（%PDF-），不合法时抛出带说明的错误 */
export async function checkPdfFile(file: File): Promise<void> {
  if (!file.name.toLowerCase().endsWith(".pdf")) throw new Error("只支持 PDF 文件")
  if (file.size > PDF_MAX_BYTES) throw new Error("文件超过 50 MB")
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  if (String.fromCharCode(...head) !== "%PDF-") throw new Error("文件内容不是 PDF")
}

const CJK = /[\u3000-\u9fff\uff00-\uffef]/

/** 两段文字之间是否要补空格：两侧都不是中日韩文字时补 */
function needsSpace(before: string, after: string) {
  const last = before.at(-1) ?? ""
  const first = after[0] ?? ""
  return last !== " " && first !== " " && !CJK.test(last) && !CJK.test(first)
}

/**
 * 按阅读顺序合并文字：同一行的片段接在一起；与上一行的垂直间距超过行高的 1.6 倍时另起一段。
 * 位置取段落第一个片段的左上角，相对页面 0～1。
 */
async function extractTexts(page: PDFPageProxy): Promise<DeckText[]> {
  const viewport = page.getViewport({ scale: 1 })
  const content = await page.getTextContent()
  const texts: DeckText[] = []
  // 用断言声明，避免控制流把它收窄为 null（flush 在闭包里改写它）
  let current = null as {
    text: string
    x: number
    y: number
    lastY: number
    lineHeight: number
  } | null

  const flush = () => {
    const text = current?.text.trim()
    if (current && text) texts.push({ text, x: current.x, y: current.y })
    current = null
  }

  for (const item of content.items) {
    if (!("str" in item)) continue
    const piece = (item as TextItem).str
    if (!piece.trim()) {
      if ((item as TextItem).hasEOL && current) current.text += " "
      continue
    }
    const [x, y] = viewport.convertToViewportPoint(item.transform[4] ?? 0, item.transform[5] ?? 0)
    const height = Math.abs(item.height) || 12
    const top = (y - height) / viewport.height
    const left = x / viewport.width
    if (current && Math.abs(y - current.lastY) <= current.lineHeight * 1.6) {
      if (needsSpace(current.text, piece)) current.text += " "
      current.text += piece
      current.lastY = y
    } else {
      flush()
      current = { text: piece, x: left, y: top, lastY: y, lineHeight: height }
    }
  }
  flush()
  return texts.map((t) => ({
    text: t.text,
    x: Math.min(Math.max(t.x, 0), 1),
    y: Math.min(Math.max(t.y, 0), 1)
  }))
}

/** 顶层书签按目标页号转为章节；解析不了的书签跳过 */
async function readChapters(pdf: PDFDocumentProxy): Promise<DeckChapter[]> {
  const outline = await pdf.getOutline().catch(() => null)
  if (!outline) return []
  const chapters: DeckChapter[] = []
  for (const entry of outline) {
    try {
      const dest =
        typeof entry.dest === "string" ? await pdf.getDestination(entry.dest) : entry.dest
      const ref = dest?.[0]
      if (!ref || typeof ref !== "object") continue
      const index = await pdf.getPageIndex(ref as Parameters<typeof pdf.getPageIndex>[0])
      chapters.push({ title: entry.title.trim() || `第 ${index + 1} 页`, page: index + 1 })
    } catch {
      // 指向外部链接或已失效的书签不转章节
    }
  }
  return chapters
    .sort((a, b) => a.page - b.page)
    .filter((chapter, i, all) => i === 0 || chapter.page !== all[i - 1]?.page)
}

/** 打开 PDF；加密、损坏或页数超限时抛出带说明的错误 */
export async function openPdf(file: Blob): Promise<PdfInfo> {
  const pdfjs = await loadPdfjs()
  let pdf: PDFDocumentProxy
  try {
    pdf = await pdfjs.getDocument({
      data: new Uint8Array(await file.arrayBuffer()),
      // 中文等 CID 字体要靠 cMap 才能提取文字；public/ 里没有这些文件，按 pdfjs 版本取 CDN
      cMapUrl: `${PDFJS_ASSETS}@${pdfjs.version}/cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${PDFJS_ASSETS}@${pdfjs.version}/standard_fonts/`
    }).promise
  } catch (error) {
    const name = error instanceof Error ? error.name : ""
    throw new Error(
      name === "PasswordException" ? "PDF 已加密，无法导入" : "PDF 文件损坏或无法解析"
    )
  }
  if (pdf.numPages > PDF_MAX_PAGES) {
    void pdf.destroy()
    throw new Error(`页数超过 ${PDF_MAX_PAGES} 页`)
  }
  // 逐页读尺寸：横页竖页可能混排，渲染时按本页尺寸放入
  const pageSizes: { width: number; height: number }[] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n)
    const { width, height } = page.getViewport({ scale: 1 })
    pageSizes.push({ width, height })
    page.cleanup()
  }
  const chapters = await readChapters(pdf)

  return {
    pageCount: pdf.numPages,
    pageSizes,
    chapters,
    async readTexts(pageNumber) {
      const page = await pdf.getPage(pageNumber)
      try {
        return await extractTexts(page)
      } finally {
        page.cleanup()
      }
    },
    destroy() {
      void pdf.destroy()
    }
  }
}
