/**
 * 助理面板：右侧抽屉。当前为占位，待接入智能文档页的自建对话
 * （见 docs/design/sdoc/sense-ui-tech.md「智能文档页的对话」）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Bot } from "lucide-react"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet"

interface AssistantDockProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AssistantDock({ open, onOpenChange }: AssistantDockProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[420px] sm:max-w-[420px]">
        <SheetHeader>
          <SheetTitle>助理</SheetTitle>
          <SheetDescription>与助理一起探索、生成与整理知识</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 items-center justify-center p-6">
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Bot />
              </EmptyMedia>
              <EmptyTitle>对话即将接入</EmptyTitle>
              <EmptyDescription>
                助理将围绕当前画板中的文档回答问题、生成内容并以提案修改文档。
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </div>
      </SheetContent>
    </Sheet>
  )
}
