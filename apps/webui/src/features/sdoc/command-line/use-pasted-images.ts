/**
 * 命令行粘贴的图片：从剪贴板取出图片文件（截图等），在本地生成预览地址，不上传。
 * 预览地址用 URL.createObjectURL 生成，移除、清空与卸载时释放。最多 MAX_PASTED_IMAGES 张，多出的忽略。
 *
 * @example
 * const images = usePastedImages()
 * <input onPaste={images.onPaste} />
 * images.clear() // 提交后清空
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { sdocDebug } from "../runtime/debug-log"

export const MAX_PASTED_IMAGES = 9

export interface PastedImage {
  id: string
  file: File
  /** 本地预览地址（blob:），只在本标签页有效 */
  url: string
}

export function usePastedImages() {
  const [images, setImages] = useState<PastedImage[]>([])
  // 卸载时释放仍在用的预览地址
  const latest = useRef(images)
  latest.current = images
  useEffect(
    () => () => {
      for (const image of latest.current) URL.revokeObjectURL(image.url)
    },
    []
  )

  const onPaste = useCallback((e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files).filter((file) => file.type.startsWith("image/"))
    if (files.length === 0) return
    // 只有图片时不让浏览器再粘贴文字（如文件名）；同时有文字时文字照常粘贴
    if (!e.clipboardData.types.includes("text/plain")) e.preventDefault()
    setImages((current) => {
      const room = MAX_PASTED_IMAGES - current.length
      if (files.length > room) {
        sdocDebug.warn(
          "command-line",
          `最多 ${MAX_PASTED_IMAGES} 张图片，忽略 ${files.length - Math.max(room, 0)} 张`
        )
      }
      const added = files.slice(0, Math.max(room, 0)).map((file) => ({
        id: crypto.randomUUID(),
        file,
        url: URL.createObjectURL(file)
      }))
      return [...current, ...added]
    })
  }, [])

  const remove = useCallback((id: string) => {
    setImages((current) => {
      const target = current.find((image) => image.id === id)
      if (target) URL.revokeObjectURL(target.url)
      return current.filter((image) => image.id !== id)
    })
  }, [])

  const clear = useCallback(() => {
    setImages((current) => {
      for (const image of current) URL.revokeObjectURL(image.url)
      return []
    })
  }, [])

  return { images, onPaste, remove, clear }
}
