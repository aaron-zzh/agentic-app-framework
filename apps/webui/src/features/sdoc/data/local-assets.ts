/**
 * 本地素材库：前端原型阶段的二进制素材（配音音频、导入的 PDF 副本）存 IndexedDB，
 * 文档里以素材引用 { source: "local", id } 记录；平台文件的本地副本按 sys-file:{fileId} 为键保存。
 * 读取时转成 blob: 地址并缓存，同一素材只建一个地址。后端素材存储接入后由素材解析器替换。
 *
 * @author AaronZZH & Kiro
 */

const DB_NAME = "aaf-sdoc-assets"
const STORE = "assets"

let dbPromise: Promise<IDBDatabase> | null = null
const urlCache = new Map<string, string>()

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("无法打开本地素材库"))
  })
  return dbPromise
}

/** 在一个事务里执行请求，事务完成后返回请求结果 */
async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T> | undefined
): Promise<T | undefined> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const request = action(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(request?.result)
    tx.onerror = () => reject(tx.error ?? new Error("本地素材库读写失败"))
    tx.onabort = () => reject(tx.error ?? new Error("本地素材库写入被中止，可能是空间不足"))
  })
}

export const localAssets = {
  /** 保存素材，返回素材 ID；传 id 时按该 ID 保存（覆盖） */
  async save(blob: Blob, id: string = crypto.randomUUID()): Promise<string> {
    await run("readwrite", (store) => store.put(blob, id))
    const cached = urlCache.get(id)
    if (cached) URL.revokeObjectURL(cached)
    urlCache.delete(id)
    return id
  },

  /** 取素材的 blob: 地址；素材不存在时为 null */
  async url(id: string): Promise<string | null> {
    const cached = urlCache.get(id)
    if (cached) return cached
    const blob = await run<Blob>("readonly", (store) => store.get(id))
    if (!(blob instanceof Blob)) return null
    const url = URL.createObjectURL(blob)
    urlCache.set(id, url)
    return url
  },

  async remove(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return
    await run("readwrite", (store) => {
      for (const id of ids) store.delete(id)
      return undefined
    })
    for (const id of ids) {
      const url = urlCache.get(id)
      if (url) URL.revokeObjectURL(url)
      urlCache.delete(id)
    }
  }
}
