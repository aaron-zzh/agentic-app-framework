/**
 * 模板库的数据与动作：
 * - useTemplates：读一份文件夹包含的模板（默认「空间 → 模板」），经 TanStack Query 按 uid 读取，与其他地方共用缓存；
 * - useCreateFromTemplate：套用模板新建文档，保存后在焦点画板打开。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueries, useQueryClient } from "@tanstack/react-query"
import { useCallback, useState } from "react"
import { toast } from "sonner"
import { SDOC_FOLDER_UIDS, type SdocDocSummary } from "../data/fixtures"
import { sdocQueryKeys, useSdocDoc } from "../data/queries"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useOpenDoc } from "../workspace/use-open-doc"
import { applyTemplate } from "./apply-template"

/** 文件夹包含的模板，按包含顺序；不是模板的子文档不列出 */
export function useTemplates(folderUid: string = SDOC_FOLDER_UIDS.templates): {
  templates: SdocDocSummary[]
  isLoading: boolean
} {
  const { docs } = useSdocRuntime()
  const folder = useSdocDoc(folderUid)
  const results = useQueries({
    queries: (folder.data?.contains ?? []).map((uid) => ({
      queryKey: sdocQueryKeys.doc(uid),
      queryFn: () => docs.getDoc(uid)
    }))
  })
  const templates = results.flatMap((result) =>
    result.data?.kind === "template" ? [result.data] : []
  )
  return { templates, isLoading: folder.isLoading || results.some((result) => result.isLoading) }
}

/** 套用模板新建文档；creating 为正在套用的模板 uid */
export function useCreateFromTemplate(): {
  create: (template: SdocDocSummary) => Promise<boolean>
  creating: string | null
} {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  const openDoc = useOpenDoc()
  const [creating, setCreating] = useState<string | null>(null)

  const create = useCallback(
    async (template: SdocDocSummary) => {
      setCreating(template.uid)
      try {
        const doc = applyTemplate(template)
        await docs.createDocs([doc])
        await queryClient.invalidateQueries({ queryKey: sdocQueryKeys.all })
        openDoc(doc.uid)
        toast.success(`已新建「${doc.title}」`, { description: `来自模板「${template.title}」` })
        return true
      } catch (error) {
        toast.error("新建失败", { description: error instanceof Error ? error.message : undefined })
        return false
      } finally {
        setCreating(null)
      }
    },
    [docs, queryClient, openDoc]
  )

  return { create, creating }
}
