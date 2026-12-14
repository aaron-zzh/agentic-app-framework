/**
 * 焦点画板及其文档：属性区与监控区共用。
 *
 * @example
 * const { boardId, doc } = useFocusedDoc()
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useSdocDoc } from "../data/queries"
import { useWorkspaceStore } from "./workspace-store"

export function useFocusedDoc() {
  const boardId = useWorkspaceStore((s) => s.focusedId)
  const docUid = useWorkspaceStore(
    (s) => s.boards.find((b) => b.id === s.focusedId)?.docUid ?? null
  )
  const { data: doc } = useSdocDoc(docUid)
  return { boardId, docUid, doc: doc ?? null }
}
