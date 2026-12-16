/**
 * 从模板新建模块 sdoc.template-picker（浮层）：收到命令 doc.new 时打开模板库对话框，
 * 点「使用」套用模板新建文档，成功后关闭对话框并在焦点画板打开新文档。模板来自「空间 → 模板」文件夹。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { TemplateGallery } from "./TemplateGallery"
import { useCreateFromTemplate, useTemplates } from "./use-templates"

export function TemplatePickerDialog() {
  const { commands } = useSdocRuntime()
  const [open, setOpen] = useState(false)
  const { templates, isLoading } = useTemplates()
  const { create, creating } = useCreateFromTemplate()

  useEffect(
    () =>
      commands.subscribe(({ type }) => {
        if (type === "doc.new") setOpen(true)
      }),
    [commands]
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>从模板新建</DialogTitle>
          <DialogDescription>选一个模板，新建的文档会在当前画板打开。</DialogDescription>
        </DialogHeader>
        <TemplateGallery
          templates={templates}
          isLoading={isLoading}
          creating={creating}
          onUse={async (template) => {
            if (await create(template)) setOpen(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
