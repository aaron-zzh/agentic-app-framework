/**
 * 演讲者：在线演示的数字人形象。可用数字人 = 本组织的数字人在前、平台数字人（如「零」）在后；
 * 优先用关联了助理的数字人（复用助理的形象），没有时用第一个可用的数字人；都没有时返回 undefined，播放器显示名称首字占位。
 * 数字人列表经 TanStack Query 读取，不复制到 Zustand。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useMemo } from "react"
import type { DigitalHuman } from "@/features/digital-human/types"
import { useDigitalHumans, usePlatformDigitalHumans } from "@/lib/api/rest/digital-human"
import type { Presenter } from "../sense-ui/paged/paged-nodes"

export function pickPresenter(list: DigitalHuman[] | undefined): DigitalHuman | undefined {
  const active = (list ?? []).filter((item) => item.status === "active")
  return active.find((item) => item.assistantId !== undefined) ?? active[0]
}

/** 可用的数字人：本组织的在前、平台的在后（同一 id 只保留一次） */
export function useAvailableDigitalHumans(): { list: DigitalHuman[]; isPending: boolean } {
  const own = useDigitalHumans({ pageNo: 1, pageSize: 50 })
  const platform = usePlatformDigitalHumans()
  const list = useMemo(() => {
    const merged = [...(own.data?.list ?? []), ...(platform.data ?? [])]
    const seen = new Set<string>()
    return merged.filter((item) => {
      const id = String(item.id)
      if (seen.has(id)) return false
      seen.add(id)
      return item.status === "active"
    })
  }, [own.data, platform.data])
  return { list, isPending: own.isPending || platform.isPending }
}

export function usePresenter(): { presenter?: Presenter; digitalHuman?: DigitalHuman } {
  const { list } = useAvailableDigitalHumans()
  return useMemo(() => {
    const digitalHuman = pickPresenter(list)
    return {
      digitalHuman,
      presenter: digitalHuman
        ? { name: digitalHuman.name, imageUrl: digitalHuman.avatarImageUrl }
        : undefined
    }
  }, [list])
}
