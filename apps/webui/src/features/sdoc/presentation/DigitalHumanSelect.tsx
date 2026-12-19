/**
 * 选数字人（AAF-144）：生成数字人口型视频与导入后串联数字人时用。
 * 列表与演讲者（use-presenter.ts）同一查询，只列可用的数字人；未选时由 useDigitalHumanChoice 按 pickPresenter 给默认值。
 *
 * @example
 * const choice = useDigitalHumanChoice()
 * <DigitalHumanSelect choice={choice} />
 * submit({ kind: "AVATAR", digitalHumanId: choice.id ?? undefined, ... })
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo, useState } from "react"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import type { DigitalHuman } from "@/features/digital-human/types"
import { useDigitalHumans } from "@/lib/api/rest/digital-human"
import { pickPresenter } from "./use-presenter"

/** 选中的数字人：id 为字符串（GraphQL ID），没有可用数字人时为 null */
export interface DigitalHumanChoice {
  list: DigitalHuman[]
  id: string | null
  setId: (id: string) => void
  isPending: boolean
}

export function useDigitalHumanChoice(): DigitalHumanChoice {
  const { data, isPending } = useDigitalHumans({ pageNo: 1, pageSize: 50 })
  const [picked, setPicked] = useState<string | null>(null)
  const list = useMemo(() => (data?.list ?? []).filter((item) => item.status === "active"), [data])
  const fallback = pickPresenter(list)
  const id =
    picked && list.some((item) => String(item.id) === picked)
      ? picked
      : fallback
        ? String(fallback.id)
        : null
  return { list, id, setId: setPicked, isPending }
}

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
