/**
 * 「更新配音与数字人」确认框（AAF-145，12-20 确认：时间线改句间停顿只写时间并标「配音待更新」，花钱的更新只在这里确认后提交）：
 * 列出待更新的页，扣费前预估取后端 estimateSdocCourse（reviewedOnly: false，与结算同源；可复用的句子音频重新拼接不计费，
 * 开启数字人时数字人按新配音重新生成会计费）；取不到预估时只列页并说明以实际为准。确认后提交配音（开启数字人时串联数字人），可取消。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useSdocCourseEstimate } from "../data/queries"

export interface MediaUpdateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  docUid: string
  versionNo: number | undefined
  /** 待更新的页（页序从 0）与标题 */
  pages: { index: number; title?: string }[]
  avatarEnabled: boolean
  submitting: boolean
  onConfirm: () => void
}

export function MediaUpdateDialog({
  open,
  onOpenChange,
  docUid,
  versionNo,
  pages,
  avatarEnabled,
  submitting,
  onConfirm
}: MediaUpdateDialogProps) {
  const {
    data: estimate,
    isPending,
    isError
  } = useSdocCourseEstimate({
    uid: docUid,
    versionNo,
    pages: pages.map((page) => page.index),
    reviewedOnly: false,
    enabled: open
  })
  const what = avatarEnabled ? "配音与数字人" : "配音"
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>更新{what}</DialogTitle>
          <DialogDescription>
            这些页改过句间停顿，画板里播放的仍是旧配音。更新后整页配音按新停顿重新拼接
            {avatarEnabled ? "，数字人按新配音重新生成" : ""}。
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="max-h-48 rounded-md border">
          <ul className="divide-y text-sm">
            {pages.map((page) => (
              <li key={page.index} className="flex gap-2 px-3 py-1.5">
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  第 {page.index + 1} 页
                </span>
                {page.title && <span className="min-w-0 truncate">{page.title}</span>}
              </li>
            ))}
          </ul>
        </ScrollArea>
        <div aria-live="polite" className="text-sm">
          {isPending ? (
            <span className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              正在预估费用
            </span>
          ) : isError || !estimate ? (
            <span className="text-muted-foreground">暂时取不到预估，积分以实际生成为准。</span>
          ) : (
            <span className="tabular-nums">
              预计配音 {estimate.narrationSeconds} 秒
              {avatarEnabled ? `、数字人 ${estimate.avatarSeconds} 秒` : ""}，约 {estimate.credits}{" "}
              积分
            </span>
          )}
          <p className="mt-1 text-muted-foreground text-xs">
            未变的句子沿用已有音频，只重新拼接，不重新计费
            {avatarEnabled ? "；数字人按时长计费" : ""}。
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            disabled={submitting || pages.length === 0}
            onClick={() => {
              onConfirm()
              onOpenChange(false)
            }}
          >
            更新 {pages.length} 页
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
