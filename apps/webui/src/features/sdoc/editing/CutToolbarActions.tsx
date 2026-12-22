/**
 * 「剪辑」工具栏右组（AAF-145 #14503，原时间线面板的批量操作迁来）：
 * - 起草讲稿…（选页 + 要求，TranscriptDraftPopover；整份还没有讲稿时为主按钮）；
 * - 配音 ▾ →「全部页」；生成数字人 ▾ →「全部页」（只在开启数字人时显示；没有讲解数字人时不可用，提示可回到课程设定选择）；
 * - 更新配音与数字人（N 页）：有「配音待更新」的页时出现，先经确认框（含扣费预估）再提交，绝不在未确认时计费（12-20 确认）。
 * 宽度不足时配音、数字人与更新收进「更多」菜单（触发器直接用 buttonVariants 类名，不套 Button；菜单宽取最长一项、项不换行）。
 * 手动操作不带 reviewedOnly（12-20 修订）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown, MoreHorizontal, RefreshCw } from "lucide-react"
import { useState } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import {
  TranscriptDraftPopover,
  type TranscriptPageOption
} from "../presentation/TranscriptDraftPopover"
import { staleAudioPages } from "../presentation/timeline-adapter"
import { narrationDataSchema, unitData } from "../sense-ui/core/model/content.schema"
import { pageTitleOf } from "../sense-ui/core/timeline/paged-timeline"
import { useEditingSessionStore } from "./editing-session-store"
import { MediaUpdateDialog } from "./MediaUpdateDialog"
import type { FocusedCut } from "./use-focused-cut"
import type { useMediaActions } from "./use-media-actions"

const TRIGGER = cn(buttonVariants({ variant: "outline", size: "sm" }), "h-7 gap-1 px-2 text-xs")

export function CutToolbarActions({
  cut,
  media
}: {
  cut: FocusedCut
  media: ReturnType<typeof useMediaActions>
}) {
  const { review, view, timeline } = cut
  const uid = review.doc.uid
  const content = review.review.content
  const selection = useEditingSessionStore((s) => s.selection[uid] ?? null)
  const select = useEditingSessionStore((s) => s.select)
  const [updateOpen, setUpdateOpen] = useState(false)
  const current = selection ? (selection.kind === "page" ? selection.index : selection.page) : 0
  const stale = staleAudioPages(content, view)
  const avatarReason = media.digitalHumanId ? null : "先在课程设定中选择讲解数字人"
  const noTranscript = review.rows.every((row) => !row.hasTranscript)
  const updateLabel = `更新${media.avatarEnabled ? "配音与数字人" : "配音"}（${stale.length} 页）`

  const transcriptPages: TranscriptPageOption[] = timeline.pages.map((page) => ({
    index: page.index,
    drafted: Boolean(page.narration),
    manual:
      unitData(content, page.narration, narrationDataSchema)?.transcriptMeta?.source === "manual"
  }))

  /** 媒体操作的菜单项（宽时为两个下拉，窄时收进「更多」） */
  const narrationItem = (
    <DropdownMenuItem onClick={() => media.submitMedia("NARRATION")}>
      配音 · 全部页
    </DropdownMenuItem>
  )
  const avatarItem = media.avatarEnabled ? (
    <DropdownMenuItem disabled={avatarReason !== null} onClick={() => media.submitMedia("AVATAR")}>
      生成数字人 · 全部页
    </DropdownMenuItem>
  ) : null
  const avatarHint = media.avatarEnabled && avatarReason && (
    <DropdownMenuItem onClick={() => select(uid, null)}>
      {avatarReason}（打开课程设定）
    </DropdownMenuItem>
  )

  return (
    <>
      <TranscriptDraftPopover
        pages={transcriptPages}
        current={current}
        disabled={media.submitting}
        primary={noTranscript}
        onConfirm={media.submitTranscript}
      />
      <div className="@2xl:flex hidden items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger className={TRIGGER} disabled={media.submitting}>
            配音
            <ChevronDown className="size-3" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => media.submitMedia("NARRATION")}>
              全部页
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {media.avatarEnabled && (
          <DropdownMenu>
            <DropdownMenuTrigger className={TRIGGER} disabled={media.submitting}>
              生成数字人
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                disabled={avatarReason !== null}
                onClick={() => media.submitMedia("AVATAR")}
              >
                全部页
              </DropdownMenuItem>
              {avatarHint}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {stale.length > 0 && (
          <Button size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => setUpdateOpen(true)}>
            <RefreshCw className="size-3" />
            {updateLabel}
          </Button>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="更多"
          className={cn(TRIGGER, "relative @2xl:hidden")}
          disabled={media.submitting}
        >
          <MoreHorizontal className="size-3.5" />
          {stale.length > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-0.5 right-0.5 size-1.5 rounded-full bg-amber-500"
            />
          )}
        </DropdownMenuTrigger>
        {/* 菜单项不换行：内容宽取最长一项，不随窄小的触发器 */}
        <DropdownMenuContent
          align="end"
          className="w-auto min-w-44 [&_[role=menuitem]]:whitespace-nowrap"
        >
          {narrationItem}
          {avatarItem}
          {avatarHint}
          {stale.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setUpdateOpen(true)}>{updateLabel}</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <MediaUpdateDialog
        open={updateOpen}
        onOpenChange={setUpdateOpen}
        docUid={uid}
        versionNo={review.doc.versionNo}
        pages={stale.map((index) => {
          const page = view.pages[index]
          return { index, title: page ? pageTitleOf(page, content) : undefined }
        })}
        avatarEnabled={media.avatarEnabled}
        submitting={media.submitting}
        onConfirm={() => media.updateStaleMedia(stale)}
      />
    </>
  )
}
