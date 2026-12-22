/**
 * 起草讲稿弹层（AAF-144 #14410）：监控区「剪辑」工具栏的「起草讲稿…」入口（AAF-145 由原时间线面板迁来），本页与批量共用。
 * 弹层内勾选页（默认当前页，可全选 / 清空），填写附加要求（最多 500 字），确认后交给调用方提交一个 TRANSCRIPT 任务。
 * 提交范围由 transcriptScope 计算：只选一页且该页是手动讲稿时 force 重写；多页不 force，手动页由后端跳过。
 *
 * @example
 * <TranscriptDraftPopover
 *   pages={[{ index: 0, drafted: true, manual: false }]}
 *   current={0}
 *   disabled={submit.isPending}
 *   onConfirm={({ pages, instruction }) => submitTranscript(pages, instruction)}
 * />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean } from "@aaf/hooks"
import { PenLine } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { Textarea } from "@/components/ui/textarea"
import { TRANSCRIPT_INSTRUCTION_MAX } from "../runtime/resolvers"

/** 弹层里列出的一页 */
export interface TranscriptPageOption {
  /** 页序（从 0 起） */
  index: number
  /** 有配音单元，可起草讲稿 */
  drafted: boolean
  /** 讲稿来源为手动 */
  manual: boolean
}

/** 提交讲稿任务的范围 */
export interface TranscriptScope {
  /** 所选页序；为空表示全部页 */
  pages: number[] | undefined
  /** 只选一页且为手动讲稿时强制重写 */
  force: boolean
  /** 多页时会被后端跳过的手动讲稿页数 */
  skippedManual: number
}

/**
 * 计算讲稿任务范围：选中全部可选页时 pages 为空（全部页，与原「全部页」一致）；
 * 只选一页且为手动讲稿时 force；多页时统计将被跳过的手动页。
 */
export function transcriptScope(
  selected: readonly number[],
  options: readonly TranscriptPageOption[]
): TranscriptScope {
  const selectable = options.filter((page) => page.drafted)
  const picked = selectable.filter((page) => selected.includes(page.index))
  const manualCount = picked.filter((page) => page.manual).length
  if (picked.length === 1) {
    return { pages: [picked[0]?.index ?? 0], force: manualCount === 1, skippedManual: 0 }
  }
  return {
    pages:
      picked.length === selectable.length && selectable.length === options.length
        ? undefined
        : picked.map((page) => page.index),
    force: false,
    skippedManual: manualCount
  }
}

interface TranscriptDraftPopoverProps {
  pages: TranscriptPageOption[]
  /** 当前选中页，打开时默认勾选 */
  current: number
  disabled?: boolean
  /** 整份还没有讲稿时用主按钮样式 */
  primary?: boolean
  onConfirm: (request: { scope: TranscriptScope; instruction: string }) => void
}

export function TranscriptDraftPopover({
  pages,
  current,
  disabled,
  primary = false,
  onConfirm
}: TranscriptDraftPopoverProps) {
  const uid = useId()
  const open = useBoolean()
  const [picked, setPicked] = useState<number[]>([])
  const [instruction, setInstruction] = useState("")
  const selectable = pages.filter((page) => page.drafted)
  const scope = transcriptScope(picked, pages)
  const count = scope.pages?.length ?? selectable.length

  const onOpenChange = (next: boolean) => {
    // 每次打开默认只勾选当前页（当前页不可起草时不勾选）；要求保留上次输入
    if (next) setPicked(pages.some((p) => p.index === current && p.drafted) ? [current] : [])
    open.setValue(next)
  }

  const toggle = (index: number, checked: boolean) =>
    setPicked((list) =>
      checked ? [...list.filter((i) => i !== index), index] : list.filter((i) => i !== index)
    )

  const confirm = () => {
    onConfirm({ scope, instruction: instruction.trim() })
    open.onFalse()
  }

  return (
    <Popover open={open.value} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            size="sm"
            variant={primary ? "default" : "outline"}
            className="h-7 px-2 text-xs"
            disabled={disabled}
          />
        }
      >
        起草讲稿…
      </PopoverTrigger>
      <PopoverContent align="end" side="top" className="w-80">
        <div className="flex items-center justify-between">
          <PopoverTitle>起草讲稿</PopoverTitle>
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              onClick={() => setPicked(selectable.map((page) => page.index))}
            >
              全选
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-6 px-2 text-xs"
              onClick={() => setPicked([])}
            >
              清空
            </Button>
          </div>
        </div>
        <fieldset className="grid max-h-40 grid-cols-5 gap-1.5 overflow-y-auto" aria-label="选择页">
          {pages.map((page) => {
            const id = `${uid}-page-${page.index}`
            return (
              <Label
                key={page.index}
                htmlFor={id}
                className="gap-1 font-normal text-xs tabular-nums"
                title={page.drafted ? undefined : "本页没有讲稿（固定时长）"}
              >
                <Checkbox
                  id={id}
                  checked={picked.includes(page.index)}
                  disabled={!page.drafted}
                  onCheckedChange={(checked) => toggle(page.index, checked)}
                />
                {page.index + 1}
                {page.manual && (
                  <PenLine className="size-3 text-muted-foreground" aria-label="手动讲稿" />
                )}
              </Label>
            )
          })}
        </fieldset>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${uid}-instruction`} className="text-xs">
            要求
          </Label>
          <Textarea
            id={`${uid}-instruction`}
            value={instruction}
            maxLength={TRANSCRIPT_INSTRUCTION_MAX}
            onChange={(e) => setInstruction(e.target.value.slice(0, TRANSCRIPT_INSTRUCTION_MAX))}
            rows={3}
            placeholder="如：面向初学者，每页约 40 秒"
            className="min-h-16 resize-none text-sm"
          />
          <span className="self-end text-muted-foreground text-xs tabular-nums">
            {instruction.length}/{TRANSCRIPT_INSTRUCTION_MAX}
          </span>
        </div>
        {scope.force && (
          <p className="text-amber-600 text-xs">将覆盖本页手动修改的讲稿（可在版本历史找回）</p>
        )}
        {scope.skippedManual > 0 && (
          <p className="text-muted-foreground text-xs">
            {scope.skippedManual} 页为手动讲稿，将跳过；要重写请只选这一页
          </p>
        )}
        <Button size="sm" disabled={disabled || count === 0} onClick={confirm}>
          起草 {count} 页
        </Button>
      </PopoverContent>
    </Popover>
  )
}
