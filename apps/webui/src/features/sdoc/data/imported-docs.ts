/**
 * 导入的文档（本地数据）：用户导入课件等操作生成的完整文档，存 localStorage，与内置文档的本地修改分开。
 * 后端文档存储（AAF-134）接入后由文档解析器替换，不保留两套。
 * 短码按用户文档规则生成：8 位随机 base62，与已有文档不重复（见 docs/design/sdoc/cockpit.md「短码」）。
 *
 * @author AaronZZH & Kiro
 */

import type { SdocDocSummary } from "./fixtures"

const IMPORTED_KEY = "aaf-sdoc-imported-docs"
const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"

function read(): SdocDocSummary[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(IMPORTED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as SdocDocSummary[]) : []
  } catch {
    return []
  }
}

/** 写入失败（如超出本地存储配额）时抛出带说明的错误 */
function write(docs: SdocDocSummary[]): void {
  try {
    window.localStorage.setItem(IMPORTED_KEY, JSON.stringify(docs))
  } catch {
    throw new Error("本地存储空间不足，无法保存导入的文档")
  }
}

/** UUIDv7：前 48 位为毫秒时间戳，按时间有序（文档 ID 规则见 sense-ui-tech.md） */
export function newUuidV7(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  const ms = Date.now()
  for (let i = 0; i < 6; i++) bytes[i] = Math.floor(ms / 2 ** (8 * (5 - i))) & 0xff
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** 8 位随机 base62 短码，避开 taken 中已有的短码；与已有文档撞码的概率可忽略，写入时仍由仓库核对 */
export function newShortCode(taken: (code: string) => boolean): string {
  const bytes = new Uint8Array(8)
  for (;;) {
    crypto.getRandomValues(bytes)
    const code = Array.from(bytes, (byte) => BASE62[byte % 62]).join("")
    if (!taken(code)) return code
  }
}

export const importedDocs = {
  list: read,

  get(uid: string): SdocDocSummary | null {
    return read().find((doc) => doc.uid === uid) ?? null
  },

  /** 一次写入多份文档（同 uid 覆盖） */
  put(docs: SdocDocSummary[]): void {
    const uids = new Set(docs.map((doc) => doc.uid))
    write([...read().filter((doc) => !uids.has(doc.uid)), ...docs])
  },

  /** 改一份文档的内容层与更新时间 */
  updateContent(uid: string, content: unknown): SdocDocSummary {
    const docs = read()
    const index = docs.findIndex((doc) => doc.uid === uid)
    const current = docs[index]
    if (!current) throw new Error("文档不存在")
    const next = { ...current, content, updatedAt: new Date().toISOString() }
    docs[index] = next
    write(docs)
    return next
  },

  remove(uids: readonly string[]): void {
    const removed = new Set(uids)
    write(read().filter((doc) => !removed.has(doc.uid)))
  }
}
