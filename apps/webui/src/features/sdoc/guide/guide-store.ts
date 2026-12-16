/**
 * 引导层的界面状态：正在进行的向导（向导文档与当前步）、现有标记、看过的向导。
 * 向导步骤属于文档，这里只记向导文档的短码与步号，步骤由 GuideHost 读文档得到，不复制文档数据。
 * 看过的向导（走完或跳过）按用户记在本地，供以后「第一次使用时自动开始」判断；现在只从工具箱开始。
 *
 * @author AaronZZH & Kiro
 */

import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { GuideMarkItem } from "../sense-ui/widgets/guide-layer"
import type { GuideMark } from "../sense-ui/widgets/guide-layer.schema"

interface GuideState {
  /** 正在进行的向导文档短码 */
  tourCode: string | null
  step: number
  marks: GuideMarkItem[]
  /** 用户 id → 看过的向导短码 */
  seen: Record<string, string[]>
  start: (code: string) => void
  setStep: (step: number) => void
  /** 结束向导，并记为该用户看过 */
  finish: (userId: string | undefined) => void
  addMarks: (marks: GuideMark[]) => void
  dismissMark: (id: string) => void
  clearMarks: () => void
}

let markSeq = 0

export const useGuideStore = create<GuideState>()(
  persist(
    (set, get) => ({
      tourCode: null,
      step: 0,
      marks: [],
      seen: {},
      start: (code) => set({ tourCode: code, step: 0 }),
      setStep: (step) => set({ step }),
      finish: (userId) => {
        const { tourCode, seen } = get()
        if (!tourCode) return
        const key = userId ?? "anonymous"
        const list = seen[key] ?? []
        set({
          tourCode: null,
          step: 0,
          seen: list.includes(tourCode) ? seen : { ...seen, [key]: [...list, tourCode] }
        })
      },
      addMarks: (marks) =>
        set((state) => ({
          // 同一锚点只留最新的一个标记
          marks: [
            ...state.marks.filter((item) => !marks.some((mark) => mark.anchor === item.anchor)),
            ...marks.map((mark) => ({ ...mark, id: `mark-${++markSeq}` }))
          ]
        })),
      dismissMark: (id) =>
        set((state) => ({ marks: state.marks.filter((item) => item.id !== id) })),
      clearMarks: () => set({ marks: [] })
    }),
    {
      name: "aaf-sdoc-guide",
      storage: createJSONStorage(() => localStorage),
      // 只持久化看过的向导；进行中的向导与标记是临时的
      partialize: (state) => ({ seen: state.seen })
    }
  )
)
