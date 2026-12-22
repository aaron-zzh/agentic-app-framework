/**
 * 数字人选择器（AAF-144）：课程设定表单与导入窗口共用。
 * 选择状态由 useDigitalHumanChoice 提供，本组件只负责展示与选择。
 *
 * @example
 * const choice = useDigitalHumanChoice()
 * <DigitalHumanSelect choice={choice} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import type { DigitalHumanChoice } from "./use-digital-human-choice"

export function DigitalHumanSelect({
  choice,
  disabled
}: {
  choice: DigitalHumanChoice
  disabled?: boolean
}) {
  if (choice.isPending) return <span className="text-muted-foreground text-xs">读取数字人…</span>
  if (choice.list.length === 0) {
    return <span className="text-muted-foreground text-xs">还没有可用的数字人</span>
  }
  return (
    <Select
      value={choice.id ?? ""}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) choice.setId(next)
      }}
    >
      <SelectTrigger size="sm" aria-label="选择数字人" className="min-w-28 text-xs">
        <SelectValue placeholder="选择数字人">
          {(selected: string | null) =>
            choice.list.find((item) => String(item.id) === selected)?.name ?? "选择数字人"
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {choice.list.map((item) => (
          <SelectItem key={item.id} value={String(item.id)}>
            {item.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
