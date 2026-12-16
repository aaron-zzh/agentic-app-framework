/**
 * 导入记录（本地数据）：导入过程的业务数据，不是文档——原文件（已上传为平台文件）、格式、目标演示、页数与导入报告。
 * 后端接入后为 sdoc_import 表（见 docs/design/sdoc/presentation.md「应用的组成」）。
 * 平台文件的访问地址只记在这里，文档中只有素材引用。
 *
 * @author AaronZZH & Kiro
 */

const RECORDS_KEY = "aaf-sdoc-imports"

/** 导入时上传的一个原文件 */
export interface ImportedFile {
  name: string
  size: number
  fileId: number
  url: string
}

export interface ImportRecord {
  id: string
  /** 生成的演示文档 */
  docUid: string
  format: "pdf" | "image" | "markdown"
  files: ImportedFile[]
  pageCount: number
  /** 没有可提取文字的页（PDF 疑似扫描件） */
  textlessPages: number[]
  /** 导入报告：跳过的内容等 */
  warnings: string[]
  durationMs: number
  importedAt: string
}

function read(): ImportRecord[] {
  if (typeof window === "undefined") return []
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECORDS_KEY) ?? "[]")
    return Array.isArray(parsed) ? (parsed as ImportRecord[]) : []
  } catch {
    return []
  }
}

export const importRecords = {
  list: read,
  forDoc: (docUid: string) => read().find((record) => record.docUid === docUid) ?? null,
  /** 平台文件的访问地址（导入时上传得到） */
  fileUrl(fileId: string): string | null {
    for (const record of read()) {
      const file = (record.files ?? []).find((item) => String(item.fileId) === fileId)
      if (file) return file.url
    }
    return null
  },
  put(record: ImportRecord): void {
    const records = read().filter((item) => item.id !== record.id)
    window.localStorage.setItem(RECORDS_KEY, JSON.stringify([...records, record]))
  }
}
