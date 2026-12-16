/**
 * 模板库：分类筛选 + 搜索 + 模板卡片。模板库视图（画板中打开「模板」文件夹）与「从模板新建」对话框共用。
 * 卡片显示封面（没有时用图标）、名称、适用场景与分类；可套用的模板点「使用」新建文档，即将推出的只列出。
 * 点卡片其余位置打开模板文档本身（预览）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Search } from "lucide-react"
import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils/index"
import type { SdocDocSummary } from "../data/fixtures"
import { TEMPLATE_CATEGORIES } from "../data/templates"
import { getSdocIcon } from "../runtime/icons"
import { canApplyTemplate } from "./apply-template"

const ALL = "all"

function categoryLabel(key: string | undefined): string {
  return TEMPLATE_CATEGORIES.find((category) => category.key === key)?.label ?? "其他"
}

function TemplateCard({
  template,
  creating,
  onUse,
  onPreview
}: {
  template: SdocDocSummary
  creating: boolean
  onUse: (template: SdocDocSummary) => void
  onPreview?: (template: SdocDocSummary) => void
}) {
  const Icon = getSdocIcon(template.icon ?? "layout-template")
  const usable = canApplyTemplate(template)
  return (
    <div
      className={cn(
        "group flex flex-col overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md",
        !usable && "opacity-70"
      )}
    >
      <button
        type="button"
        disabled={!onPreview}
        onClick={() => onPreview?.(template)}
        className="flex flex-1 flex-col text-left disabled:cursor-default"
      >
        <div className="relative flex aspect-[16/9] items-center justify-center overflow-hidden bg-muted">
          {template.meta?.cover ? (
            // biome-ignore lint/performance/noImgElement: 封面地址写在模板文档里，可为任意地址
            <img
              src={template.meta.cover}
              alt=""
              className="size-full object-cover transition-transform group-hover:scale-105"
            />
          ) : (
            <Icon className="size-10 text-muted-foreground transition-transform group-hover:scale-110" />
          )}
          {template.meta?.comingSoon && (
            <Badge variant="secondary" className="absolute top-2 right-2">
              即将推出
            </Badge>
          )}
        </div>
        <div className="flex-1 space-y-1 p-3">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium text-sm">{template.title}</span>
            <Badge variant="outline" className="ml-auto shrink-0">
              {categoryLabel(template.meta?.category)}
            </Badge>
          </div>
          <p className="line-clamp-2 text-muted-foreground text-xs">
            {template.meta?.purpose ?? template.summary}
          </p>
        </div>
      </button>
      <div className="px-3 pb-3">
        <Button
          size="sm"
          variant={usable ? "default" : "outline"}
          className="w-full"
          disabled={!usable || creating}
          onClick={() => onUse(template)}
        >
          {usable ? (creating ? "新建中…" : "使用") : "即将推出"}
        </Button>
      </div>
    </div>
  )
}

export function TemplateGallery({
  templates,
  isLoading,
  creating,
  onUse,
  onPreview,
  className
}: {
  templates: SdocDocSummary[]
  isLoading: boolean
  /** 正在套用的模板 uid */
  creating: string | null
  onUse: (template: SdocDocSummary) => void
  onPreview?: (template: SdocDocSummary) => void
  className?: string
}) {
  const [category, setCategory] = useState<string>(ALL)
  const [query, setQuery] = useState("")

  // 只列出有模板的分类，按 TEMPLATE_CATEGORIES 的顺序
  const categories = useMemo(
    () =>
      TEMPLATE_CATEGORIES.filter((item) =>
        templates.some((template) => template.meta?.category === item.key)
      ),
    [templates]
  )

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return templates.filter((template) => {
      if (category !== ALL && template.meta?.category !== category) return false
      if (!keyword) return true
      return [template.title, template.summary, template.meta?.purpose ?? ""].some((text) =>
        text.toLowerCase().includes(keyword)
      )
    })
  }, [templates, category, query])

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索模板"
            aria-label="搜索模板"
            className="pl-8"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="模板分类">
          {[{ key: ALL, label: "全部" }, ...categories].map((item) => (
            <Button
              key={item.key}
              size="sm"
              role="tab"
              aria-selected={category === item.key}
              variant={category === item.key ? "secondary" : "ghost"}
              onClick={() => setCategory(item.key)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>
      {isLoading ? (
        <p className="text-muted-foreground text-sm">加载模板…</p>
      ) : visible.length === 0 ? (
        <p className="text-muted-foreground text-sm">没有符合条件的模板</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-4">
          {visible.map((template) => (
            <TemplateCard
              key={template.uid}
              template={template}
              creating={creating === template.uid}
              onUse={onUse}
              onPreview={onPreview}
            />
          ))}
        </div>
      )}
    </div>
  )
}
