/**
 * 视频的可播放地址（AAF-148）：平台文件要鉴权，<video> 直接请求不带令牌会 401，
 * 经素材解析（AssetResolver，sys.file）取 blob 的 objectURL；其余地址直接播放。按来源缓存，不过期。
 *
 * @example
 * const { data: src } = useVideoSrc(video)
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useQuery } from "@tanstack/react-query"
import { sdocQueryKeys } from "../data/queries"
import type { SdocDocVideo } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { videoSourceOf } from "./playlist"

export function useVideoSrc(video: SdocDocVideo | null | undefined, enabled = true) {
  const { assets } = useSdocRuntime()
  const source = video ? videoSourceOf(video) : null
  const id = source ? (source.kind === "file" ? source.id : source.url) : ""
  return useQuery({
    queryKey: sdocQueryKeys.videoSrc(source?.kind ?? "none", id),
    queryFn: async () => {
      if (!source) return null
      if (source.kind === "url") return source.url
      return assets.load({ source: "sys.file", id: source.id })
    },
    enabled: enabled && source !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY
  })
}
