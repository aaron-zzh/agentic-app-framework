/**
 * 条目解析：把文档包含的子文档（contains）转成条目（标题、摘要、图标、引用），
 * 以及按列表块的声明取条目（items 字面值，或 from: "contains"）。经 TanStack Query 按 uid 读取子文档摘要，与其他地方共用缓存，
 * 同一轮渲染内的读取由解析器合并为一次请求。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueries } from "@tanstack/react-query"
import type { SdocDocSummary } from "../data/fixtures"
import { sdocQueryKeys } from "../data/queries"
import type { ListItem } from "../sense-ui/core/list-item"
import type { Block } from "./content-schemas"
import { useSdocRuntime } from "./SdocRuntimeProvider"

/** 子文档 → 条目；不带类型（画板上文件夹与普通文档对用户不作区分） */
function toItem(doc: SdocDocSummary): ListItem {
  return {
    key: doc.uid,
    title: doc.title,
    description: doc.summary,
    icon: doc.icon,
    ref: doc.uid
  }
}

/** 子文档 → 条目（只读摘要）；尚未读到的子文档暂不列出 */
export function useContainsItems(uids: readonly string[]): {
  items: ListItem[]
  isLoading: boolean
} {
  const { docs } = useSdocRuntime()
  const results = useQueries({
    queries: uids.map((uid) => ({
      queryKey: sdocQueryKeys.summary(uid),
      queryFn: () => docs.getDocSummary(uid)
    }))
  })
  const items = results.flatMap((result) => (result.data ? [toItem(result.data)] : []))
  return { items, isLoading: results.some((result) => result.isLoading) }
}

/** 列表块的条目：字面条目在前，from: "contains" 时接上本文档的子文档 */
export function blockItems(
  block: Extract<Block, { kind: "list" }>,
  containsItems: ListItem[]
): ListItem[] {
  return [...(block.items ?? []), ...(block.from === "contains" ? containsItems : [])]
}
