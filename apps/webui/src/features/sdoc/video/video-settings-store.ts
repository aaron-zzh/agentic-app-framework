/**
 * 视频视图的界面偏好（AAF-148）：连播、倍速、显示分页位置。只是本人的界面偏好，存本地，不写进文档；
 * 读回时逐项校验（normalizeVideoSettings），坏值用默认。
 *
 * @example
 * const autoplay = useVideoSettingsStore((s) => s.autoplay)
 * useVideoSettingsStore.getState().setShowPages(true)
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import {
  DEFAULT_VIDEO_SETTINGS,
  normalizeVideoSettings,
  VIDEO_RATES,
  type VideoSettings
} from "./playlist"

interface VideoSettingsState extends VideoSettings {
  setAutoplay: (autoplay: boolean) => void
  setShowPages: (showPages: boolean) => void
  setRate: (rate: number) => void
}

export const useVideoSettingsStore = create<VideoSettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_VIDEO_SETTINGS,
      setAutoplay: (autoplay) => set({ autoplay }),
      setShowPages: (showPages) => set({ showPages }),
      setRate: (rate) => {
        if (VIDEO_RATES.some((item) => item === rate)) set({ rate })
      }
    }),
    {
      name: "aaf-sdoc-video-settings",
      storage: createJSONStorage(() => localStorage),
      partialize: ({ autoplay, rate, showPages }) => ({ autoplay, rate, showPages }),
      merge: (persisted, current) => ({ ...current, ...normalizeVideoSettings(persisted) })
    }
  )
)
