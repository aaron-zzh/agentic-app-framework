/**
 * 数字座舱落地页默认主题色：用户未选主题色（default）时，在落地页挂上 theme-sdoc，离开时移除。
 * 用户选了主题色时由全站 ThemeColorSync 负责，这里不处理。
 * 类挂在 html 上，弹窗、抽屉等 portal 内容也能拿到主题色。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect } from "react"
import { useUIStore } from "@/lib/store/ui-store"

const SDOC_THEME_CLASS = "theme-sdoc"

export function useSdocBrandTheme() {
  const themeColor = useUIStore((s) => s.themeColor)

  useEffect(() => {
    if (themeColor !== "default") return
    const root = document.documentElement
    root.classList.add(SDOC_THEME_CLASS)
    return () => root.classList.remove(SDOC_THEME_CLASS)
  }, [themeColor])
}
