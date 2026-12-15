/**
 * 富文本视图（视图种类 rich-text，自动投影视图）：把文档内容中的块（content.blocks）按顺序排成一篇富文本，遇到 page 块分页。
 * 块是存储结构，富文本是呈现方式。画板引擎处理每一块：文字块的内容是 Markdown（GFM：粗体、斜体、代码、链接、列表、表格），
 * 按富文本排版；列表块标了视图种类（view）时，交给该视图的列表渲染器（如 card-flip、card-stack），否则用默认列表。
 * 列表条目来自块的 items，或 from: "contains" 时取本文档包含的子文档。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { useState } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { type Block, blocksSchema } from "../runtime/content-schemas"
import { getSdocIcon } from "../runtime/icons"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { blockItems, useContainsItems } from "../runtime/use-list-items"
import type { ListRendererProps, ViewRenderProps } from "../runtime/view-registry"
import type { ListItem } from "../sense-ui/core/list-item"
import { issueText } from "../sense-ui/core/schema"
import { useOpenDoc } from "../workspace/use-open-doc"

/** 文档内容中的块：内容为 { blocks: [...] } 时取出并校验 */
export function parseBlocks(content: unknown): { blocks: Block[]; error: string } {
  const raw = (content as { blocks?: unknown } | undefined)?.blocks
  if (raw === undefined) return { blocks: [], error: "" }
  const parsed = blocksSchema.safeParse(raw)
  return parsed.success
    ? { blocks: parsed.data, error: "" }
    : { blocks: [], error: issueText(parsed.error) }
}

/** 按 page 块分页：第一页标题为空，之后每页以对应 page 块的标题命名 */
function toPages(blocks: Block[]): { title: string; blocks: Block[] }[] {
  const pages: { title: string; blocks: Block[] }[] = [{ title: "", blocks: [] }]
  for (const block of blocks) {
    if (block.kind === "page") pages.push({ title: block.title, blocks: [] })
    else pages[pages.length - 1]?.blocks.push(block)
  }
  return pages.filter((page, index) => index === 0 || page.blocks.length > 0 || page.title)
}

/** 默认列表：标题、类型、摘要，引用了文档的条目可点击打开 */
function DefaultList({ items, onOpen }: ListRendererProps) {
  if (items.length === 0) return <p className="text-muted-foreground text-sm">（无条目）</p>
  return (
    <ul className="divide-y rounded-lg border">
      {items.map((item) => {
        const Icon = getSdocIcon(item.icon ?? "square")
        return (
          <li key={item.key}>
            <button
              type="button"
              disabled={!item.ref}
              onClick={() => item.ref && onOpen(item.ref)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-accent disabled:cursor-default"
            >
              <Icon className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.title}</span>
                {item.description && (
                  <span className="block truncate text-muted-foreground text-xs">
                    {item.description}
                  </span>
                )}
              </span>
              {item.subtitle && (
                <span className="shrink-0 text-muted-foreground text-xs">{item.subtitle}</span>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function BlockView({ block, containsItems }: { block: Block; containsItems: ListItem[] }) {
  const { views } = useSdocRuntime()
  const openDoc = useOpenDoc()
  if (block.kind === "text") {
    return (
      <div className="prose prose-sm dark:prose-invert max-w-none">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{block.text}</ReactMarkdown>
      </div>
    )
  }
  if (block.kind !== "list") return null
  const items = blockItems(block, containsItems)
  const Renderer = (block.view && views.get(block.view)?.listRenderer) || DefaultList
  return (
    <section className="space-y-2">
      {block.title && (
        <h3 className="font-medium text-sm">
          {block.title}
          {block.view && (
            <span className="ml-2 font-normal text-muted-foreground text-xs">
              {views.get(block.view)?.label ?? block.view}
            </span>
          )}
        </h3>
      )}
      <Renderer items={items} onOpen={openDoc} />
    </section>
  )
}

export function RichTextView({ doc }: ViewRenderProps) {
  const { blocks, error } = parseBlocks(doc.content)
  const { items: containsItems } = useContainsItems(doc.contains ?? [])
  const [pageIndex, setPageIndex] = useState(0)
  if (error) return <p className="p-4 text-destructive text-sm">块不合法：{error}</p>
  if (blocks.length === 0) {
    return <p className="p-4 text-muted-foreground text-sm">此文档没有块，可切换到纯文本视图</p>
  }
  const pages = toPages(blocks)
  const current = Math.min(pageIndex, pages.length - 1)
  const page = pages[current]

  return (
    <div className="flex h-full flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-6 p-6">
          <h2 className="font-semibold text-lg">{page?.title || doc.title}</h2>
          {page?.blocks.map((block) => (
            <BlockView key={block.id} block={block} containsItems={containsItems} />
          ))}
        </div>
      </ScrollArea>
      {pages.length > 1 && (
        <footer className="flex shrink-0 items-center justify-center gap-3 border-t py-2 text-sm">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="上一页"
            disabled={current === 0}
            onClick={() => setPageIndex(current - 1)}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="tabular-nums">
            {current + 1} / {pages.length}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="下一页"
            disabled={current === pages.length - 1}
            onClick={() => setPageIndex(current + 1)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </footer>
      )}
    </div>
  )
}
