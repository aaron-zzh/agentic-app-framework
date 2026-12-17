/**
 * 导航预览（视图种类 nav-preview，自动投影视图）：按分组列出导航区数据文档的导航项，
 * 显示每项打开的是文档还是命令（不显示文档类型）。被引文档只读摘要（标题、图标）。只读；改导航到源码视图。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useSdocDocSummary } from "../data/queries"
import { type NavEntry, navDocContentSchema } from "../runtime/content-schemas"
import { getSdocIcon } from "../runtime/icons"
import type { ViewRenderProps } from "../runtime/view-registry"
import { issueText } from "../sense-ui/core/schema"

const STYLE_LABELS = { icon: "图标行", section: "分组", footer: "底部" } as const

function EntryRow({ entry }: { entry: NavEntry }) {
  const { data: doc } = useSdocDocSummary(entry.ref ?? null)
  const Icon = getSdocIcon(entry.icon ?? doc?.icon ?? "square")
  return (
    <li className="flex items-center gap-2 py-1.5 text-sm">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{entry.label ?? doc?.title ?? entry.key}</span>
      <span className="ml-auto shrink-0 text-muted-foreground text-xs">
        {entry.command ? `命令 ${entry.command}` : "文档"}
      </span>
    </li>
  )
}

export function NavPreview({ doc }: ViewRenderProps) {
  const parsed = navDocContentSchema.safeParse(doc.content)
  if (!parsed.success) {
    return <p className="p-4 text-destructive text-sm">导航内容不合法：{issueText(parsed.error)}</p>
  }
  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-md space-y-4 p-4">
        <h2 className="font-semibold">{parsed.data.title}</h2>
        {parsed.data.groups.map((group) => (
          <section key={group.key}>
            <div className="mb-1 flex items-center gap-2">
              <span className="font-medium text-sm">{group.key}</span>
              <Badge variant="secondary">{STYLE_LABELS[group.style]}</Badge>
            </div>
            <ul className="divide-y rounded-lg border px-3">
              {group.items.map((entry) => (
                <EntryRow key={entry.key} entry={entry} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </ScrollArea>
  )
}
