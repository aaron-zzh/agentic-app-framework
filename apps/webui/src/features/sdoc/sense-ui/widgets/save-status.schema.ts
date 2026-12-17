/**
 * sense.save-status 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const SAVE_STATES = ["saved", "editing", "saving", "offline", "syncing", "error"] as const

export const saveStatusPropsSchema = z.object({
  state: z
    .enum(SAVE_STATES)
    .default("saved")
    .describe("保存状态：已保存、编辑中、保存中、离线、同步中、保存失败"),
  savedAt: z
    .number()
    .optional()
    .describe("最近一次保存的时间（毫秒时间戳），已保存时显示「几秒前、几分钟前」"),
  pending: z.number().int().min(0).default(0).describe("离线时待同步、同步中剩余的改动数"),
  message: z.string().optional().describe("保存失败时悬停显示的原因")
})
