/**
 * 卡片占位封面：条目还没有自己的封面图时，按条目键从宿主的本地封面图 /assets/images/cover/cover-{n}.webp 中固定选一张。
 * 同一个键始终得到同一张图，刷新或重新排序不会换图。地址经宿主的 asset 解析（如 CDN）。
 *
 * @example
 * const cover = usePlaceholderCover()
 * <span style={{ backgroundImage: cover(item.key) }} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback } from "react"
import { useSenseUi } from "./provider"

const COVER_COUNT = 11

/** 返回「键 → 可直接写进 backgroundImage 的 url(...)」 */
export function usePlaceholderCover(): (key: string) => string {
  const { asset } = useSenseUi()
  return useCallback(
    (key: string) => {
      let hash = 0
      for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
      const n = (hash % COVER_COUNT) + 1
      return `url('${asset(`/assets/images/cover/cover-${n}.webp`)}')`
    },
    [asset]
  )
}
