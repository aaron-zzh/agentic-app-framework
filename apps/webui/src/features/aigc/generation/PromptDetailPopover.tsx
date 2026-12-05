/**
 * 提示词详情弹出框——查看生成所用完整提示词与模型，支持复制与复用。
 * @author AaronZZH & Kiro
 */

"use client"

import { Copy, FileText, PencilLine } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { copyToClipboard } from "@/lib/utils/copy-to-clipboard"

interface PromptDetailPopoverProps {
  prompt: string
  model?: string | null
  /** 复用提示词：填入创作输入框，不自动提交 */
  onReuse?: () => void
  triggerClassName?: string
}

export function PromptDetailPopover({
  prompt,
  model,
  onReuse,
  triggerClassName
}: PromptDetailPopoverProps) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="查看提示词"
            title="查看提示词"
            className={cn("shrink-0", triggerClassName)}
            onClick={(event) => event.stopPropagation()}
          />
        }
      >
        <FileText />
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-sm">提示词</span>
          {model ? (
            <Badge variant="secondary" className="max-w-40 truncate">
              {model}
            </Badge>
          ) : null}
        </div>
        <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words text-muted-foreground text-xs leading-relaxed">
          {prompt}
        </p>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              copyToClipboard(prompt).then(
                () => toast.success("提示词已复制"),
                () => toast.error("复制失败")
              )
            }
          >
            <Copy />
            复制
          </Button>
          {onReuse ? (
            <Button type="button" size="sm" onClick={onReuse}>
              <PencilLine />
              复用提示词
            </Button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}
