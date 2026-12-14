/**
 * 数字座舱的视频与封面地址。大文件只放在 CDN：配置了 NEXT_PUBLIC_ASSETS_URL 时用其前缀，
 * 本地开发（为空）也从 CDN 读取，不需要把大文件放进 public/。
 *
 * @author AaronZZH & Kiro
 */

import { cdn } from "@/lib/utils/asset-url"

const SDOC_MEDIA_BASE = process.env.NEXT_PUBLIC_ASSETS_URL || "https://cdn.aaronzzh.cn"

export function sdocMedia(path: string): string {
  return cdn(path, SDOC_MEDIA_BASE)
}
