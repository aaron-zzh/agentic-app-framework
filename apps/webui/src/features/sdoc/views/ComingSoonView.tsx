/**
 * 开发中视图（视图种类 coming-soon）：在画板里呈现即将上线页（app/(dev)/coming-soon 的页面组件），
 * 供尚未实现的入口跳转。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import ComingSoonPage from "@/app/(dev)/coming-soon/page"
import { ScrollArea } from "@/components/ui/scroll-area"

export function ComingSoonView() {
  return (
    <ScrollArea className="h-full">
      <div className="flex min-h-full flex-col">
        <ComingSoonPage />
      </div>
    </ScrollArea>
  )
}
