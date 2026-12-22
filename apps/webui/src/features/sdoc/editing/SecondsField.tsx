/**
 * 秒数输入（AAF-145 #14504，属性区的停顿与时长字段共用）：显示秒、离开输入框或回车即保存（毫秒，截到范围内），
 * 值没变或输入不合法时不保存并恢复原值。只读时显示文字。本期手写数字字段，不做通用表单（12-20 确认）。
 *
 * @example
 * <SecondsField label="尾部停顿（秒）" valueMs={500} minMs={0} maxMs={10_000} step={0.1} onCommit={save} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useId, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatSeconds } from "../sense-ui/core/timeline/format"

export interface SecondsFieldProps {
  label: string
  valueMs: number
  minMs: number
  maxMs: number
  /** 步长（秒） */
  step: number
  readOnly?: boolean
  /** 输入框下方的说明 */
  hint?: string
  onCommit: (valueMs: number) => void
}

export function SecondsField({
  label,
  valueMs,
  minMs,
  maxMs,
  step,
  readOnly,
  hint,
  onCommit
}: SecondsFieldProps) {
  const id = useId()
  const hintId = useId()
  const shown = formatSeconds(valueMs)
  const [draft, setDraft] = useState(shown)
  // 外部值变化（保存成功、撤销、拖动手柄）时同步输入框
  useEffect(() => setDraft(shown), [shown])

  const commit = () => {
    const seconds = Number(draft)
    if (draft.trim() === "" || !Number.isFinite(seconds)) {
      setDraft(shown)
      return
    }
    const next = Math.round(Math.min(Math.max(seconds * 1000, minMs), maxMs))
    setDraft(formatSeconds(next))
    if (next !== valueMs) onCommit(next)
  }

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <Label htmlFor={id} className="font-normal text-muted-foreground text-xs">
          {label}
        </Label>
        {hint && (
          <p id={hintId} className="mt-0.5 text-muted-foreground text-xs">
            {hint}
          </p>
        )}
      </div>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        min={minMs / 1000}
        max={maxMs / 1000}
        value={draft}
        readOnly={readOnly}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur()
          if (event.key === "Escape") setDraft(shown)
        }}
        className="h-8 w-20 shrink-0 text-right tabular-nums"
      />
    </div>
  )
}
