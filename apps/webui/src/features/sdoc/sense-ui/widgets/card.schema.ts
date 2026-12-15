/**
 * sense.card 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const cardPropsSchema = z.object({
  title: z.string().default("").describe("卡片标题"),
  badge: z.string().optional().describe("标题旁的徽标文字，如「示例」")
})
