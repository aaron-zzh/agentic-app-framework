/**
 * 地址栏与焦点画板双向同步，地址统一为短路径 /sdoc/{短码}：
 * - 地址 → 画板：进入、刷新、粘贴链接或后退、前进到 /sdoc/{短码} 时，按短码找到文档；已有画板打开着它就把焦点移过去，
 *   否则打开到焦点画板。短码不存在时记调试信息，画板不变；
 * - 画板 → 地址：焦点画板的文档变化（打开文档、切换焦点、关闭画板）时，用 history.pushState 记一条历史，
 *   地址栏换成该文档的短路径（焦点画板为空时为 /sdoc），浏览器后退、前进即可在打开过的文档间切换。
 *   第一次同步（进入页面时）用 replaceState，不多记一条。
 * 用原生 history 改写地址：Next.js 会同步 usePathname，不触发路由跳转、不重挂页面。
 *
 * @example
 * useDocUrlSync() // 工作区页面中调用一次
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"
import { useSdocDocSummary } from "../data/queries"
import { sdocDebug } from "../runtime/debug-log"
import { useFocusedDoc } from "./use-focused-doc"
import { docPath, shortCodeOf, WORKSPACE_PATH } from "./workspace-path"
import { useWorkspaceStore } from "./workspace-store"

export function useDocUrlSync() {
  const pathname = usePathname()
  const code = shortCodeOf(pathname)
  const openDoc = useWorkspaceStore((s) => s.openDoc)
  const focus = useWorkspaceStore((s) => s.focus)
  const { docUid: focusedUid, doc: focused } = useFocusedDoc()
  // 只需 uid：按短码读摘要，完整文档由画板按 uid 读取
  const { data: target, isFetched } = useSdocDocSummary(code)

  // 已同步到画板的短码；地址中的短码还没同步时，不把焦点文档写回地址栏，避免覆盖
  const appliedCode = useRef<string | null>(null)
  // 上一次写进地址栏时的焦点文档；undefined 表示还没写过
  const writtenUid = useRef<string | null | undefined>(undefined)

  useEffect(() => {
    if (code === null || appliedCode.current === code || !isFetched) return
    appliedCode.current = code
    if (!target) {
      sdocDebug.warn("workspace", `短码 ${code} 没有对应的文档`)
      return
    }
    const { boards } = useWorkspaceStore.getState()
    const opened = boards.find((board) => board.docUid === target.uid)
    if (opened) focus(opened.id)
    else openDoc(target.uid)
  }, [code, isFetched, target, openDoc, focus])

  useEffect(() => {
    if (code !== null && appliedCode.current !== code) return
    // 焦点文档还在读取（或已不存在）时不改地址栏
    if (focusedUid && !focused) return
    if (writtenUid.current === focusedUid) return
    const first = writtenUid.current === undefined
    writtenUid.current = focusedUid
    const path = focused ? docPath(focused.shortCode) : WORKSPACE_PATH
    if (window.location.pathname === path) return
    const url = `${path}${window.location.search}`
    if (first) window.history.replaceState(null, "", url)
    else window.history.pushState(null, "", url)
  }, [code, focusedUid, focused])
}
