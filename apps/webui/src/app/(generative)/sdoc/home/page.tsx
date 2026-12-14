/**
 * 智能文档落地页（公开访问）。
 *
 * @author AaronZZH & Kiro
 */

import type { Metadata } from "next"
import { SdocHomeView } from "@/sections/sdoc/view/SdocHomeView"

export const metadata: Metadata = {
  title: "数字座舱 · 智能文档",
  description: "一切皆文档的对话生成式学习与知识管理"
}

export default function Page() {
  return <SdocHomeView />
}
