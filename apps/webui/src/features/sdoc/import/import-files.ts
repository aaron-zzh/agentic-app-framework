/**
 * 导入窗口的文件规则（纯逻辑）：按文件判断格式、单个文件的大小上限、一次的文件数上限与文件名自然排序。
 * 解析与组装都在后端（见 docs/task/v0.13/AAF-143/design.md），这里只做提交前的拦截。
 *
 * @example
 * const format = importFormatOf(file) // "pdf" | "image" | "markdown" | null
 * const error = importFileError(file, ["pdf", "image"])
 * const sorted = [...files].sort(compareFileNames)
 *
 * @author AaronZZH & Kiro
 */

/** 可导入的文件格式（与导入插件 importers 的 formats 一致） */
export type ImportFormat = "pdf" | "image" | "markdown"

export const IMPORT_FORMATS: readonly ImportFormat[] = ["pdf", "image", "markdown"]

/** 一次至多导入的文件数 */
export const IMPORT_MAX_FILES = 20

const MB = 1024 * 1024

interface FormatRule {
  label: string
  /** 接受的类型：MIME 或扩展名，与 input 的 accept 同规则 */
  accept: string[]
  maxBytes: number
}

export const IMPORT_FORMAT_RULES: Record<ImportFormat, FormatRule> = {
  pdf: { label: "PDF", accept: [".pdf", "application/pdf"], maxBytes: 50 * MB },
  image: { label: "图片", accept: ["image/png", "image/jpeg", "image/webp"], maxBytes: 10 * MB },
  markdown: {
    label: "Markdown",
    accept: [".md", ".markdown", "text/markdown"],
    maxBytes: 1 * MB
  }
}

function matches(file: File, accepted: string): boolean {
  const type = accepted.toLowerCase()
  if (type.startsWith(".")) return file.name.toLowerCase().endsWith(type)
  return file.type.toLowerCase() === type
}

/** 文件的格式；不认识时为 null */
export function importFormatOf(file: File): ImportFormat | null {
  for (const format of IMPORT_FORMATS) {
    if (IMPORT_FORMAT_RULES[format].accept.some((type) => matches(file, type))) return format
  }
  return null
}

/** 开放格式的 accept 列表（交给文件选择） */
export function acceptOf(formats: readonly ImportFormat[]): string[] {
  return formats.flatMap((format) => IMPORT_FORMAT_RULES[format].accept)
}

/** 单个文件不能导入的原因；可以导入时为 null */
export function importFileError(file: File, formats: readonly ImportFormat[]): string | null {
  const format = importFormatOf(file)
  if (!format || !formats.includes(format)) return "不支持的格式"
  const rule = IMPORT_FORMAT_RULES[format]
  if (file.size > rule.maxBytes) return `${rule.label}不能超过 ${rule.maxBytes / MB} MB`
  return null
}

const collator = new Intl.Collator("zh-CN", { numeric: true, sensitivity: "base" })

/** 文件名自然排序：「第2页」排在「第10页」之前 */
export function compareFileNames(a: File, b: File): number {
  return collator.compare(a.name, b.name)
}

/** 去掉扩展名的文件名，作新建标题的默认值 */
export function baseNameOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot > 0 ? name.slice(0, dot) : name
}
