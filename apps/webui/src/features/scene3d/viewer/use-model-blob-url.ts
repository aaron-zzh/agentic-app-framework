/**
 * 鉴权模型加载（AAF-131 #13103）：把经 backendClient 取得的模型 blob 转为 objectURL 交给 ModelViewer。
 *
 * 加载器不另注入鉴权头；blob 由调用方经受保护接口获取（同 lib/utils/download-file.ts 的做法）。
 * blob 变化或卸载时清除 useGLTF 对该 URL 的缓存并 revoke objectURL，避免模型常驻内存。
 * 公开静态模型（如 AAF-130 场景页）直接使用 URL，不经过本 Hook。
 *
 * @example
 * const { data: blob } = useKnowledgeDocumentContent(kbId, documentId)
 * const url = useModelBlobUrl(blob)
 * return url ? <ModelViewer url={url} /> : <Skeleton />
 *
 * @author AaronZZH & Kiro
 */

import { useGLTF } from "@react-three/drei"
import { useEffect, useState } from "react"

interface BlobUrl {
  blob: Blob
  url: string
}

export function useModelBlobUrl(blob: Blob | undefined): string | null {
  const [current, setCurrent] = useState<BlobUrl | null>(null)

  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    setCurrent({ blob, url })
    return () => {
      useGLTF.clear(url)
      URL.revokeObjectURL(url)
    }
  }, [blob])

  // 只返回与当前 blob 对应的 URL，避免 blob 切换后的首次渲染读到已释放的地址
  return current && current.blob === blob ? current.url : null
}
