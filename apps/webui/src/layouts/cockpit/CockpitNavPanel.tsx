/**
 * 导航二级面板：列出所选分区的文档，点击打开到工作区的焦点画板。宽度由外壳分区拖动调整。
 * 「标签」分区上方显示标签云，选中标签后只列带该标签的文档。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { useSdocDocs, useSdocTags } from "@/features/sdoc/data/queries"
import type { SdocListSection } from "@/features/sdoc/runtime/resolvers"
import { TagCloud } from "@/features/sdoc/tags/TagCloud"
import { useTagFilterStore } from "@/features/sdoc/tags/tag-filter-store"
import { useWorkspaceStore } from "@/features/sdoc/workspace/workspace-store"
import { type CockpitNavPanel as NavPanelKey, useCockpitStore } from "./store"

const TITLES: Record<NavPanelKey, string> = {
  spaces: "空间",
  recent: "最近",
  tags: "标签",
  favorites: "收藏",
  inbox: "收集箱",
  trash: "垃圾箱",
  settings: "设置"
}

function DocList({ section, tag }: { section: SdocListSection; tag?: string | null }) {
  const { data: allDocs, isLoading } = useSdocDocs({ section })
  const docs = tag ? allDocs?.filter((doc) => doc.tags.includes(tag)) : allDocs
  const openDoc = useWorkspaceStore((s) => s.openDoc)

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
            <span className="block truncate font-medium text-sm">{doc.title}</span>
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

/** 「标签」分区：标签云 + 按选中标签筛选的文档列表 */
function TagPanel() {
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

export function CockpitNavPanel() {
  const navPanel = useCockpitStore((s) => s.navPanel)
  const closeNavPanel = useCockpitStore((s) => s.closeNavPanel)
  if (!navPanel) return null
  const title = TITLES[navPanel]

  return (
    <aside
      aria-label={title}
      className="flex h-full w-full flex-col bg-background/80 backdrop-blur"
    >
      <header className="flex h-10 items-center justify-between border-b px-3">
        <span className="font-medium text-sm">{title}</span>
        <Button variant="ghost" size="icon" onClick={closeNavPanel} aria-label="关闭面板">
          <X className="size-4" />
        </Button>
      </header>
      <ScrollArea className="min-h-0 flex-1">
        {navPanel === "settings" ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>设置即将上线</EmptyTitle>
              <EmptyDescription>通知频度、属性继承、关键词链接高亮等</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : navPanel === "tags" ? (
          <TagPanel />
        ) : (
          <DocList section={navPanel} />
        )}
      </ScrollArea>
    </aside>
  )
}
