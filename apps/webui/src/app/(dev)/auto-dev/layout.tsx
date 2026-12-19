/**
 * 自动开发路由布局。只在开发模式提供，生产构建一律 404。
 * @author AaronZZH & Kiro
 */

import { notFound } from "next/navigation"
import type { ReactNode } from "react"

export default function Layout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === "production") {
    notFound()
  }
  return children
}
