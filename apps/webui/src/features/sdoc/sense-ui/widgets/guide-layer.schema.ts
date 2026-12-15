/**
 * 引导层的数据形状（zod 源头）：向导文档的内容（步骤列表）与标记。
 * 类型文档「向导」的内容 schema 由 guideContentSchema 生成；标记由命令参数传入，按 guideMarkSchema 校验。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

const placementSchema = z
  .enum(["top", "bottom", "left", "right"])
  .describe("说明卡片在锚点的哪一侧；放不下时自动翻到对侧")

export const guideStepSchema = z.object({
  anchor: z.string().describe("要突出的锚点名称，如 nav、topbar.me；找不到时跳过这一步"),
  title: z.string().describe("步骤标题"),
  body: z.string().optional().describe("说明文字"),
  icon: z.string().optional().describe("lucide 图标名，显示在标题前"),
  placement: placementSchema.default("bottom"),
  interactive: z.boolean().default(false).describe("高亮框内的元素可点击，如让用户亲手点一下")
})

export const guideContentSchema = z.object({
  steps: z.array(guideStepSchema).min(1).describe("向导步骤，按顺序逐步突出")
})

export const guideMarkSchema = z.object({
  anchor: z.string().describe("标在哪个锚点上"),
  text: z.string().optional().describe("徽标上的短文字，如「在这里」"),
  icon: z.string().optional().describe("徽标上的 lucide 图标名"),
  placement: placementSchema.default("right"),
  ttl: z.number().int().positive().optional().describe("多少毫秒后自动消失；不写时点击或清除才消失")
})

export type GuideStep = z.output<typeof guideStepSchema>
export type GuideContent = z.output<typeof guideContentSchema>
export type GuideMark = z.output<typeof guideMarkSchema>
export type GuidePlacement = z.output<typeof placementSchema>
