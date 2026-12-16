/**
 * 模板库视图（视图种类 template-gallery，自动投影视图）：把文件夹包含的模板排成模板库，按分类筛选、搜索，
 * 点「使用」套用模板新建文档并在焦点画板打开，点卡片打开模板文档本身。用于「空间 → 模板」文件夹。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ScrollArea } from "@/components/ui/scroll-area"
import type { ViewRenderProps } from "../runtime/view-registry"
import { TemplateGallery } from "../templates/TemplateGallery"
import { useCreateFromTemplate, useTemplates } from "../templates/use-templates"
import { useOpenDoc } from "../workspace/use-open-doc"

export function TemplateGalleryView({ doc }: ViewRenderProps) {
  const { templates, isLoading } = useTemplates(doc.uid)
  const { create, creating } = useCreateFromTemplate()
  const openDoc = useOpenDoc()
  return (
    <ScrollArea className="h-full">
      <div className="space-y-4 p-6">
        <div>
          <h2 className="font-semibold text-lg">{doc.title}</h2>
          <p className="text-muted-foreground text-sm">{doc.summary}</p>
        </div>
        <TemplateGallery
          templates={templates}
          isLoading={isLoading}
          creating={creating}
          onUse={(template) => void create(template)}
          onPreview={(template) => openDoc(template.uid)}
        />
      </div>
    </ScrollArea>
  )
}
