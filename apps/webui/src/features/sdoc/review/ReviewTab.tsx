/**
 * 监控区「审核」页签正文（AAF-144 #14418）：工具栏 + 页卡条。数据只读文档缓存与任务列表（useFocusedReview，由监控区传入），
 * 选中页与筛选存编辑会话（按文档 uid）；选中一页时属性区收起则自动展开（用户本会话主动收起后不再自动展开），
 * 焦点画板的演示视图订阅选中页并定位。「正在播放」的底色取演示视图记下的当前页。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { useEditingSessionStore } from "../editing/editing-session-store"
import { useCurrentPageStore } from "../presentation/current-page-store"
import { useCockpitStore } from "../shell/store"
import { PageCardStrip } from "./PageCardStrip"
import { ReviewToolbar } from "./ReviewToolbar"
import {
  approveBlocker,
  filterRows,
  nextPendingIndex,
  outlineStateOf,
  reviewProgress
} from "./review-rows"
import { useReviewActions } from "./use-review-actions"
import type { FocusedReview } from "./use-review-rows"

/**
 * 选中对象时自动展开属性区；用户主动收起（选中期间由开变关）后本会话不再自动展开。
 * 审核与剪辑页签共用（AAF-145）：selected 为选中对象的键（页序或句键），没有选中时为 null。
 */
export function useAsideAutoOpen(selected: string | number | null) {
  const asideOpen = useCockpitStore((s) => s.asideOpen)
  const setAsideOpen = useCockpitStore((s) => s.setAsideOpen)
  const autoOpen = useEditingSessionStore((s) => s.asideAutoOpen)
  const disableAutoOpen = useEditingSessionStore((s) => s.disableAsideAutoOpen)
  const wasOpen = useRef(asideOpen)

  useEffect(() => {
    if (selected !== null && autoOpen && !asideOpen) setAsideOpen(true)
  }, [selected, autoOpen, asideOpen, setAsideOpen])

  useEffect(() => {
    if (wasOpen.current && !asideOpen && selected !== null) disableAutoOpen()
    wasOpen.current = asideOpen
  }, [asideOpen, selected, disableAutoOpen])
}

export function ReviewTab({ data, active }: { data: FocusedReview; active: boolean }) {
  const uid = data.doc.uid
  const selection = useEditingSessionStore((s) => s.selection[uid] ?? null)
  const select = useEditingSessionStore((s) => s.select)
  const filter = useEditingSessionStore((s) => s.reviewFilter[uid] ?? "all")
  const setFilter = useEditingSessionStore((s) => s.setReviewFilter)
  const playing = useCurrentPageStore((s) => s.pages[uid] ?? null)
  const actions = useReviewActions(data.review)
  const selected = selection?.kind === "page" ? selection.index : null
  useAsideAutoOpen(active ? selected : null)
  // 审核台只认页：剪辑页签选中的句切到这里时收为所在页（AAF-145），切回剪辑不恢复到句。
  // 页签内容常驻挂载（keepMounted），只在本页签为当前页签时收，否则剪辑页签里点句会立刻被收成页
  const cuePage = active && selection?.kind === "cue" ? selection.page : null
  useEffect(() => {
    if (cuePage !== null) select(uid, { kind: "page", index: cuePage })
  }, [cuePage, select, uid])

  const rows = data.rows
  const shown = filterRows(rows, filter)
  const progress = reviewProgress(rows)
  const outlineState = outlineStateOf(data.review.outline, data.jobs, uid)

  /** 快捷键 A：通过选中页，并选中当前筛选下的下一张未通过卡片 */
  const approveSelected = () => {
    const row = rows.find((item) => item.index === selected)
    if (!row) {
      toast.error("先选中一页")
      return
    }
    const reason = approveBlocker(row, false)
    if (reason) {
      toast.error(reason)
      return
    }
    if (row.approval === "approved") return
    void actions.approve(row).then(() => {
      const next = nextPendingIndex(shown, row.index)
      if (next !== null) select(uid, { kind: "page", index: next })
    })
  }

  if (rows.length === 0) {
    return (
      <Empty className="py-6">
        <EmptyHeader>
          <EmptyTitle className="text-sm">这份演示还没有页</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div className="flex min-h-[164px] flex-col">
      <ReviewToolbar
        data={data}
        rows={rows}
        progress={progress}
        outlineState={outlineState}
        filter={filter}
        onFilterChange={(next) => setFilter(uid, next)}
        actions={actions}
      />
      {shown.length === 0 ? (
        <p className="flex items-center gap-2 px-3 py-6 text-muted-foreground text-sm">
          没有带风险的页
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => setFilter(uid, "all")}
          >
            显示全部
          </Button>
        </p>
      ) : (
        <PageCardStrip
          docUid={uid}
          rows={shown}
          selected={selected}
          playing={playing}
          onSelect={(index) => select(uid, { kind: "page", index })}
          onDeselect={() => select(uid, null)}
          onApproveSelected={approveSelected}
        />
      )}
    </div>
  )
}
