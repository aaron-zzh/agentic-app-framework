/**
 * 在工作区的焦点画板打开文档；当前不在工作区页面（如「我的」）时先回到 /sdoc，地址栏随后换成文档的短路径（见 use-doc-url）。
 *
 * @example
 * const openDoc = useOpenDoc()
 * openDoc(doc.uid)
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { usePathname, useRouter } from "next/navigation"
import { useCallback } from "react"
import { isWorkspacePath, WORKSPACE_PATH } from "./workspace-path"
import { useWorkspaceStore } from "./workspace-store"

export function useOpenDoc() {
  const openDoc = useWorkspaceStore((s) => s.openDoc)
  const pathname = usePathname()
  const router = useRouter()

  return useCallback(
    (uid: string) => {
      openDoc(uid)
      if (!isWorkspacePath(pathname)) router.push(WORKSPACE_PATH)
    },
    [openDoc, pathname, router]
  )
}
