/**
 * 导入读取器的契约（导入插件）：每种格式一个读取器，只读本地文件、不上传，输出同一份中间结构 Deck，
 * 由 assemble 套演示模板版式组装成演示文档。上传与保存与格式无关，见 ImportDialog。
 * 后端解析接入后，读取与组装改为调用后端（传平台文件 ID），本契约与上传、保存不变。
 *
 * @author AaronZZH & Kiro
 */

export type DeckFormat = "pdf" | "image" | "markdown"

export interface DeckSize {
  width: number
  height: number
}

/** 页背景：PDF 的第几页，或一张导入的图片 */
export type DeckBackground =
  | { kind: "pdf-page"; page: number }
  | { kind: "image"; file: File; size: DeckSize }

export interface DeckPage {
  /** 页标题（Markdown 的二级标题） */
  title?: string
  /** 正文段落；level 为列表层级 */
  texts: { text: string; level?: number }[]
  background?: DeckBackground
  /** 配图：外部图片地址（Markdown 中的网络图片） */
  imageUrl?: string
}

export interface Deck {
  title: string
  /** 决定舞台方向与比例的尺寸（第一页或第一张图）；没有时用 16:9 */
  firstSize?: DeckSize
  /** PDF 原文件（页背景为 pdf-page 时） */
  pdf?: { file: File; pageCount: number; pageSizes: DeckSize[] }
  /** 封面（Markdown 的一级标题与其后第一段） */
  cover?: { title: string; subtitle: string }
  pages: DeckPage[]
  /** 章节：标题与起始页（pages 的序号，从 1 开始） */
  chapters: { title: string; page: number }[]
  /** 没有可提取文字的页（PDF 疑似扫描件） */
  textlessPages: number[]
  /** 导入报告：跳过或截断的内容 */
  warnings: string[]
}

export interface DeckReader {
  format: DeckFormat
  label: string
  /** 接受的类型：MIME、通配或扩展名，与 input 的 accept 同规则 */
  accept: string[]
  /** 单个文件上限（字节） */
  maxBytes: number
  /** 一次最多几个文件 */
  maxFiles: number
  read(
    files: File[],
    signal: AbortSignal,
    onProgress: (done: number, total: number) => void
  ): Promise<Deck>
}

/** 分页视图最多 100 页 */
export const DECK_MAX_PAGES = 100

export function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("已取消导入", "AbortError")
}
