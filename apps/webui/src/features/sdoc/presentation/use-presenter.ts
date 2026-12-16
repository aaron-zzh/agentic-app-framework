/**
 * 演讲者：在线演示的数字人形象。优先用关联了助理的数字人（复用助理的形象），
 * 没有时用第一个可用的数字人；都没有时返回 undefined，播放器显示名称首字占位。
 * 数字人列表经 TanStack Query 读取，不复制到 Zustand。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo } from "react"
import type { DigitalHuman } from "@/features/digital-human/types"
import { useDigitalHumans } from "@/lib/api/rest/digital-human"
import type { Presenter } from "../sense-ui/paged/paged-nodes"

export function pickPresenter(list: DigitalHuman[] | undefined): DigitalHuman | undefined {
  const active = (list ?? []).filter((item) => item.status === "active")
  return active.find((item) => item.assistantId !== undefined) ?? active[0]
}

export function usePresenter(): { presenter?: Presenter; digitalHuman?: DigitalHuman } {
  const { data } = useDigitalHumans({ pageNo: 1, pageSize: 50 })
  return useMemo(() => {
    const digitalHuman = pickPresenter(data?.list)
    return {
      digitalHuman,
      presenter: digitalHuman
        ? { name: digitalHuman.name, imageUrl: digitalHuman.avatarImageUrl }
        : undefined
    }
  }, [data])
}
