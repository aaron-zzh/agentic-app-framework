/**
 * 默认数字人（AAF-144）：生成数字人口型视频与导入后串联数字人时用。
 * 列表与演讲者（use-presenter.ts）同一查询，只列可用的数字人；未选时按 pickPresenter 给默认值。
 * 选择器组件是 DigitalHumanSelect，由课程设定字段（CourseSettingsFields，导入窗口与审核台共用）使用。
 *
 * @example
 * const choice = useDigitalHumanChoice()
 * submit({ kind: "AVATAR", digitalHumanId: choice.id ?? undefined, ... })
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useState } from "react"
import type { DigitalHuman } from "@/features/digital-human/types"
import { pickPresenter, useAvailableDigitalHumans } from "./use-presenter"

/** 选中的数字人：id 为字符串（GraphQL ID），没有可用数字人时为 null */
export interface DigitalHumanChoice {
  list: DigitalHuman[]
  id: string | null
  setId: (id: string) => void
  isPending: boolean
}

export function useDigitalHumanChoice(): DigitalHumanChoice {
  const { list, isPending } = useAvailableDigitalHumans()
  const [picked, setPicked] = useState<string | null>(null)
  const fallback = pickPresenter(list)
  const id =
    picked && list.some((item) => String(item.id) === picked)
      ? picked
      : fallback
        ? String(fallback.id)
        : null
  return { list, id, setId: setPicked, isPending }
}
