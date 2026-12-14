/**
 * 焦点文档提示：监控区收起时，点击切换画板（或焦点画板换了文档）后，
 * 在主区域底部、监控区展开把手上方临时显示当前文档名称，约 2 秒后淡出。
 * 首次进入不提示；监控区展开时由监控区标题栏常驻显示，不再弹出。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { FileText } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { useFocusedDoc } from "@/features/sdoc/workspace/use-focused-doc"

/** 提示显示时长（ms） */
const SHOW_MS = 2000

export function FocusDocNotice() {
  const { boardId, docUid, doc } = useFocusedDoc()
  const [shownAt, setShownAt] = useState<number | null>(null)
  const lastKeyRef = useRef<string | null>(null)
  const key = `${boardId ?? ""}:${docUid ?? ""}`

  useEffect(() => {
    // 首次挂载只记录，不提示
    if (lastKeyRef.current === null) {
      lastKeyRef.current = key
      return
    }
    if (lastKeyRef.current === key) return
    lastKeyRef.current = key
    const now = Date.now()
    setShownAt(now)
    const timer = window.setTimeout(() => setShownAt((v) => (v === now ? null : v)), SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [key])

  if (shownAt === null) return null

  return (
    <div
      key={shownAt}
      role="status"
      aria-live="polite"
      className="fade-in-0 slide-in-from-bottom-1 pointer-events-none absolute bottom-6 left-1/2 z-30 flex max-w-[60%] -translate-x-1/2 animate-in items-center gap-1.5 rounded-full border bg-popover/90 px-3 py-1 text-xs shadow-md backdrop-blur duration-200"
    >
      <FileText className="size-3.5 shrink-0 text-primary" />
      <span className="truncate">{doc?.title ?? "空画板"}</span>
    </div>
  )
}
