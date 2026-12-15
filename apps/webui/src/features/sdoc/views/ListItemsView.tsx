/**
 * 条目视图（整个画板展示文档中列表的条目）：按给定的列表渲染器生成视图种类的渲染器，
 * 翻转卡片（card-flip）、卡片堆（card-stack）都由它生成，与列表块用的是同一个列表渲染器。
 * 条目来源：文档内容中全部列表块的条目（块的 items 与 from: "contains"）；没有列表块时取文档包含的子文档。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { ComponentType } from "react"
import { ScrollArea } from "@/components/ui/scroll-area"
import { blockItems, useContainsItems } from "../runtime/use-list-items"
import type { ListRendererProps, ViewRenderProps } from "../runtime/view-registry"
import { useOpenDoc } from "../workspace/use-open-doc"
import { parseBlocks } from "./RichTextView"

export function createListItemsView(List: ComponentType<ListRendererProps>) {
  return function ListItemsView({ doc }: ViewRenderProps) {
    const openDoc = useOpenDoc()
    const { blocks, error } = parseBlocks(doc.content)
    const { items: containsItems, isLoading } = useContainsItems(doc.contains ?? [])
    if (error) return <p className="p-4 text-destructive text-sm">块不合法：{error}</p>

    const listBlocks = blocks.flatMap((block) => (block.kind === "list" ? [block] : []))
    const items =
      listBlocks.length > 0
        ? listBlocks.flatMap((block) => blockItems(block, containsItems))
        : containsItems
    // 同一文档被多个列表块引用时只展示一次
    const unique = items.filter(
      (item, index) => items.findIndex((other) => other.key === item.key) === index
    )

    return (
      <ScrollArea className="h-full">
        <div className="space-y-4 p-6">
          <h2 className="font-semibold text-lg">{doc.title}</h2>
          {isLoading && unique.length === 0 ? (
            <p className="text-muted-foreground text-sm">加载中…</p>
          ) : unique.length === 0 ? (
            <p className="text-muted-foreground text-sm">此文档没有列表条目</p>
          ) : (
            <List items={unique} onOpen={openDoc} />
          )}
        </div>
      </ScrollArea>
    )
  }
}
