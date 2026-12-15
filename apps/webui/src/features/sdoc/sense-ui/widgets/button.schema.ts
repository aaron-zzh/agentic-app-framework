/**
 * sense.button 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const buttonPropsSchema = z.object({
  label: z.string().describe("按钮文字"),
  icon: z.string().optional().describe("lucide 图标名，如 panel-bottom")
})
