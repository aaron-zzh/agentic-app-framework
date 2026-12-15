/**
 * 卡片占位封面：条目还没有自己的封面图时，按条目键从本地封面图 public/assets/images/cover 中固定选一张。
 * 同一个键始终得到同一张图，刷新或重新排序不会换图。
 *
 * @author AaronZZH & Kiro
 */

import { $url } from "@/lib/utils"

const COVER_COUNT = 11

/** 按键选一张占位封面，返回可直接写进 backgroundImage 的 url(...) */
export function placeholderCover(key: string): string {
  let hash = 0
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const n = (hash % COVER_COUNT) + 1
  return `url('${$url.cdn(`/assets/images/cover/cover-${n}.webp`)}')`
}
