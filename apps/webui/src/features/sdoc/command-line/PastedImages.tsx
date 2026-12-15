/**
 * 命令行输入框上方的图片预览：一行缩略图，可移除；点缩略图放大查看。只在本地预览，不上传。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { X } from "lucide-react"
import { useState } from "react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import type { PastedImage } from "./use-pasted-images"

/** 命令行包在 cmdk 的 Command 里，它会拦下 Enter、方向键、Home、End；这里的按钮与弹窗（门户事件也沿 React 树冒泡）不交给它，Esc 照常冒泡用于关闭弹窗 */
const COMMAND_KEYS = new Set(["Enter", "ArrowUp", "ArrowDown", "Home", "End"])

function stopToCommand(e: React.KeyboardEvent) {
  if (COMMAND_KEYS.has(e.key)) e.stopPropagation()
}

export function PastedImages({
  images,
  onRemove
}: {
  images: PastedImage[]
  onRemove: (id: string) => void
}) {
  const [viewing, setViewing] = useState<PastedImage | null>(null)
  if (images.length === 0) return null
  return (
    <>
      {/* w-0 min-w-full：缩略图换行而不撑宽命令行 */}
      <ul
        aria-label="待发送的图片"
        className="flex w-0 min-w-full flex-wrap gap-2 px-1 pt-1.5 pb-1"
      >
        {images.map((image, index) => (
          <li key={image.id} className="relative">
            <button
              type="button"
              onClick={() => setViewing(image)}
              onKeyDown={stopToCommand}
              aria-label={`查看图片 ${index + 1}`}
              className="block size-14 overflow-hidden rounded-lg border bg-background bg-center bg-cover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              style={{ backgroundImage: `url('${image.url}')` }}
            />
            <button
              type="button"
              onClick={() => onRemove(image.id)}
              onKeyDown={stopToCommand}
              aria-label={`移除图片 ${index + 1}`}
              className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="size-3" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-w-3xl p-2" onKeyDown={stopToCommand}>
          <DialogTitle className="sr-only">图片预览</DialogTitle>
          {viewing && (
            <div
              role="img"
              aria-label={viewing.file.name || "粘贴的图片"}
              className="h-[70vh] w-full rounded-md bg-center bg-contain bg-no-repeat"
              style={{ backgroundImage: `url('${viewing.url}')` }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
