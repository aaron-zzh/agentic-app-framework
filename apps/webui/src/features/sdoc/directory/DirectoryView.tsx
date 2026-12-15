/**
 * 目录视图：按目录文档的查询列出文档，点击在焦点画板打开。导航二级面板与画板都用它呈现目录文档。
 * 「标签」目录上方显示标签云，选中标签后只列带该标签的文档；垃圾箱中的文档不可打开。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Badge } from "@/components/ui/badge"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { useSdocDocs, useSdocTags } from "../data/queries"
import type { DirectoryContent, SdocListSection } from "../runtime/structure"
import { TagCloud } from "../tags/TagCloud"
import { useTagFilterStore } from "../tags/tag-filter-store"
import { useOpenDoc } from "../workspace/use-open-doc"

function DocList({ section, tag }: { section: SdocListSection; tag?: string | null }) {
  const { data: allDocs, isLoading } = useSdocDocs({ section })
  const docs = tag ? allDocs?.filter((doc) => doc.tags.includes(tag)) : allDocs
  const openDoc = useOpenDoc()

  if (isLoading) {
    return (
      <div className="space-y-2 p-3">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    )
  }
  if (!docs || docs.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>暂无内容</EmptyTitle>
          <EmptyDescription>这里还没有文档</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <ul className="space-y-1 p-2">
      {docs.map((doc) => (
        <li key={doc.uid}>
          <button
            type="button"
            onClick={() => openDoc(doc.uid)}
            disabled={section === "trash"}
            className="w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-accent disabled:cursor-default disabled:opacity-60"
          >
            <span className="flex items-center gap-2">
              <span className="truncate font-medium text-sm">{doc.title}</span>
              {section === "system" && doc.typeName && (
                <Badge variant="outline" className="shrink-0">
                  {doc.typeName}
                </Badge>
              )}
            </span>
            <span className="line-clamp-1 text-muted-foreground text-xs">{doc.summary}</span>
            {section === "tags" && (
              <span className="mt-1 flex flex-wrap gap-1">
                {doc.tags.map((name) => (
                  <Badge key={name} variant={name === tag ? "default" : "secondary"}>
                    {name}
                  </Badge>
                ))}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** 「标签」目录：标签云 + 按选中标签筛选的文档列表 */
function TagList() {
  const { data: tags = [] } = useSdocTags()
  const selectedTag = useTagFilterStore((s) => s.selectedTag)
  const selectTag = useTagFilterStore((s) => s.selectTag)

  return (
    <>
      <div className="border-b p-3">
        <TagCloud tags={tags} selected={selectedTag} onSelect={selectTag} />
      </div>
      <DocList section="tags" tag={selectedTag} />
    </>
  )
}

export function DirectoryView({ content }: { content: DirectoryContent }) {
  const { section } = content.list
  return (
    <>
      {content.note && (
        <p className="border-b px-4 py-3 text-muted-foreground text-xs">{content.note}</p>
      )}
      {section === "tags" ? <TagList /> : <DocList section={section} />}
    </>
  )
}
