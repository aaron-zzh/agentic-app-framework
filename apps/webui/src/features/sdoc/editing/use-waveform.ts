/**
 * 整页配音的波形峰值（AAF-145，12-20 确认画真实波形）：经素材解析取音频地址（平台文件为鉴权后的 objectURL），
 * 浏览器内 Web Audio decodeAudioData 解码，混为单声道后按 10 毫秒分桶取峰值（core/timeline/peaks.ts）。
 * 结果放 TanStack Query，按音频素材缓存、永不过期（素材不可变）；不进 Zustand。解码失败时没有峰值，配音轨退回按句的简易条。
 *
 * @example
 * const waveforms = usePageWaveforms(content, view, enabled)
 * waveforms.get(2) // 第 3 页的峰值
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueries } from "@tanstack/react-query"
import { useMemo } from "react"
import { sdocQueryKeys } from "../data/queries"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import {
  type AssetRef,
  type ContentLayer,
  narrationDataSchema,
  unitData
} from "../sense-ui/core/model/content.schema"
import type { PagedView } from "../sense-ui/core/model/paged-view.schema"
import { computePeaks, mixToMono, type Peaks } from "../sense-ui/core/timeline/peaks"

/** 解码用的音频上下文：全应用一个，首次解码时创建 */
let decoder: AudioContext | null = null

async function decodePeaks(url: string): Promise<Peaks> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`读取配音失败：${response.status}`)
  const bytes = await response.arrayBuffer()
  decoder ??= new AudioContext()
  const audio = await decoder.decodeAudioData(bytes)
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
  return computePeaks(mixToMono(channels), audio.sampleRate)
}

interface PageAudio {
  page: number
  asset: AssetRef
}

const NO_WAVEFORMS: ReadonlyMap<number, Peaks> = new Map()

/** 已配音各页的波形峰值（页序 → 峰值）；未加载完或失败的页不在其中 */
export function usePageWaveforms(
  content: ContentLayer | null,
  view: PagedView | null,
  enabled: boolean
): ReadonlyMap<number, Peaks> {
  const { assets } = useSdocRuntime()
  const audios = useMemo<PageAudio[]>(() => {
    if (!content || !view || !enabled) return []
    return view.pages.flatMap((page, index) => {
      const narration = unitData(content, page.narration, narrationDataSchema)
      return narration?.timing === "audio" && narration.audio
        ? [{ page: index, asset: narration.audio }]
        : []
    })
  }, [content, view, enabled])

  const results = useQueries({
    queries: audios.map(({ asset }) => ({
      queryKey: sdocQueryKeys.waveform(asset.source, asset.id),
      queryFn: async () => {
        const url = await assets.load({ source: asset.source, id: asset.id })
        if (!url) throw new Error("配音素材不存在")
        return decodePeaks(url)
      },
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 30 * 60 * 1000,
      retry: false
    }))
  })

  // 各页峰值只在加载完成时变化：以更新时刻作依赖，避免每次渲染重建 Map
  const stamp = results.map((result) => result.dataUpdatedAt).join(",")
  // biome-ignore lint/correctness/useExhaustiveDependencies: results 由 stamp 代表
  return useMemo(() => {
    if (audios.length === 0) return NO_WAVEFORMS
    const map = new Map<number, Peaks>()
    audios.forEach((audio, i) => {
      const peaks = results[i]?.data
      if (peaks) map.set(audio.page, peaks)
    })
    return map
  }, [audios, stamp])
}
