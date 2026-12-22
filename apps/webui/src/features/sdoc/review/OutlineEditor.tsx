/**
 * 属性区的大纲编辑器（AAF-144 #14418，见 ui-design.md「大纲编辑器」）：章节标题、上移 / 下移、删除空章节、新增章节；
 * 每页的目标、要点（顿号或逗号分隔）、建议时长与所在章节；不在任何章节的页列入「未分章」。
 * 字段离开时保存（写内容根 data.outline），每次保存都让大纲回到草稿；大纲已确认时顶部提示修改后需重新确认。
 * 页号点击即选中该页进入本页审核。没有大纲时显示「生成大纲」，生成中显示骨架。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react"
import { type ComponentProps, useEffect, useRef, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import type { CourseOutline } from "../sense-ui/core/model/content.schema"
import { ReasonButton } from "./ReasonButton"
import {
  addChapter,
  moveChapter,
  movePageToChapter,
  type OutlineState,
  outlineGroups,
  type ReviewRow,
  removeChapter,
  renameChapter,
  setOutlinePage,
  splitPoints
} from "./review-rows"

/** 离开时提交的输入框：本地保存草稿，值变化且离开时调用 onCommit */
function CommitInput({
  value,
  onCommit,
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "onChange" | "onBlur"> & {
  value: string
  onCommit: (next: string) => void
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <Input
      {...props}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== value) onCommit(draft)
      }}
    />
  )
}

/** 未分章在章节选择中的值 */
const UNASSIGNED = "-1"

interface OutlineEditorProps {
  docUid: string
  outline: CourseOutline | null
  outlineState: OutlineState
  rows: ReviewRow[]
  /** 默认建议时长（课程设定的单页时长或 40） */
  defaultSeconds: number
  /** 要滚动到的页（「在大纲中修改」） */
  focusPage: number | null
  onFocusHandled: () => void
  onSelectPage: (index: number) => void
  onSave: (next: CourseOutline) => void
  onGenerate: () => void
  submitting: boolean
}

export function OutlineEditor({
  docUid,
  outline,
  outlineState,
  rows,
  defaultSeconds,
  focusPage,
  onFocusHandled,
  onSelectPage,
  onSave,
  onGenerate,
  submitting
}: OutlineEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const pageCount = rows.length

  // 「在大纲中修改」：滚动到该页并聚焦目标输入框
  useEffect(() => {
    if (focusPage === null) return
    const row = rootRef.current?.querySelector<HTMLElement>(`[data-outline-page="${focusPage}"]`)
    row?.scrollIntoView({ block: "center" })
    row?.querySelector<HTMLInputElement>("input")?.focus()
    onFocusHandled()
  }, [focusPage, onFocusHandled])

  if (outlineState === "running" && !outline) {
    return (
      <div className="space-y-3" aria-busy="true">
        <p className="text-muted-foreground text-xs">正在生成大纲</p>
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-6 w-full" />
            <Skeleton className="h-6 w-full" />
          </div>
        ))}
      </div>
    )
  }

  if (!outline) {
    return (
      <Empty className="py-4">
        <EmptyHeader>
          <EmptyTitle className="text-sm">还没有大纲</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <ReasonButton
            size="sm"
            variant="outline"
            reason={submitting ? "提交中" : null}
            onClick={onGenerate}
          >
            生成大纲
          </ReasonButton>
        </EmptyContent>
      </Empty>
    )
  }

  const groups = outlineGroups(outline, pageCount)
  const pageMeta = (index: number) => outline.pages.find((page) => page.index === index)

  const renderPage = (index: number, chapter: number) => {
    const meta = pageMeta(index)
    const target = rows[index]?.targetSeconds ?? defaultSeconds
    return (
      <li key={index} data-outline-page={index} className="space-y-1.5 rounded-md border p-2">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-xs"
            onClick={() => onSelectPage(index)}
          >
            第 {index + 1} 页
          </Button>
          <Select
            value={String(chapter)}
            onValueChange={(next) => {
              if (next === null) return
              const value = Number(next)
              if (value !== chapter) onSave(movePageToChapter(outline, index, value))
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={`第 ${index + 1} 页的章节`}
              className="h-7 max-w-36 text-xs"
            >
              <SelectValue>
                {(selected: string | null) =>
                  selected === UNASSIGNED || selected === null
                    ? "未分章"
                    : outline.chapters[Number(selected)]?.title || `第 ${Number(selected) + 1} 章`
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {outline.chapters.map((item, i) => (
                <SelectItem key={i} value={String(i)}>
                  {item.title || `第 ${i + 1} 章`}
                </SelectItem>
              ))}
              <SelectItem value={UNASSIGNED}>未分章</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <CommitInput
          aria-label={`第 ${index + 1} 页的目标`}
          placeholder="目标"
          value={meta?.goal ?? ""}
          maxLength={40}
          className="h-7 text-xs"
          onCommit={(goal) => onSave(setOutlinePage(outline, index, { goal }, target))}
        />
        <div className="flex items-center gap-2">
          <CommitInput
            aria-label={`第 ${index + 1} 页的要点`}
            placeholder="要点，以顿号分隔"
            value={(meta?.points ?? []).join("、")}
            className="h-7 flex-1 text-xs"
            onCommit={(text) =>
              onSave(
                setOutlinePage(outline, index, { points: splitPoints(text).slice(0, 4) }, target)
              )
            }
          />
          <CommitInput
            aria-label={`第 ${index + 1} 页的建议时长（秒）`}
            type="number"
            inputMode="numeric"
            min={5}
            max={600}
            value={String(meta?.seconds ?? target)}
            className="h-7 w-16 text-xs"
            onCommit={(text) => {
              const seconds = Number.parseInt(text, 10)
              if (!Number.isFinite(seconds) || seconds <= 0) return
              onSave(setOutlinePage(outline, index, { seconds: Math.min(seconds, 600) }, target))
            }}
          />
          <span className="text-muted-foreground text-xs">秒</span>
        </div>
      </li>
    )
  }

  return (
    <div ref={rootRef} className="space-y-3">
      {outline.status === "approved" && (
        <Alert>
          <AlertDescription>修改大纲后需要重新确认</AlertDescription>
        </Alert>
      )}
      {groups.chapters.map((chapter, i) => (
        <section key={`${docUid}-${i}`} className="space-y-2">
          <div className="flex items-center gap-1">
            <CommitInput
              aria-label={`第 ${i + 1} 章标题`}
              value={chapter.title}
              placeholder={`第 ${i + 1} 章`}
              className="h-7 flex-1 font-medium text-sm"
              onCommit={(title) => onSave(renameChapter(outline, i, title))}
            />
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="上移章节"
              disabled={i === 0}
              onClick={() => onSave(moveChapter(outline, i, -1))}
            >
              <ArrowUp />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="下移章节"
              disabled={i === groups.chapters.length - 1}
              onClick={() => onSave(moveChapter(outline, i, 1))}
            >
              <ArrowDown />
            </Button>
            <ReasonButton
              size="icon-sm"
              variant="ghost"
              aria-label="删除章节"
              reason={chapter.pages.length > 0 ? "先把页移到其他章节" : null}
              onClick={() => onSave(removeChapter(outline, i))}
            >
              <Trash2 />
            </ReasonButton>
          </div>
          <ul className="space-y-1.5 pl-2">{chapter.pages.map((page) => renderPage(page, i))}</ul>
        </section>
      ))}
      {groups.unassigned.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-medium text-muted-foreground text-sm">
            未分章（{groups.unassigned.length} 页）
          </h3>
          <ul className="space-y-1.5 pl-2">
            {groups.unassigned.map((page) => renderPage(page, Number(UNASSIGNED)))}
          </ul>
        </section>
      )}
      <Button
        size="sm"
        variant="ghost"
        onClick={() => onSave(addChapter(outline, `第 ${outline.chapters.length + 1} 章`))}
      >
        <Plus className="size-3.5" />
        新增章节
      </Button>
    </div>
  )
}
