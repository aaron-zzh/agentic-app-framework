/**
 * sense.empty-state 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 * 两个动作的回调由宿主接线（如画板把它们投递为命令），不属于可序列化属性。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const emptyStatePropsSchema = z.object({
  title: z.string().default("这里还是空的").describe("标题"),
  description: z.string().optional().describe("说明"),
  primaryLabel: z.string().default("新建").describe("主动作按钮文字"),
  secondaryLabel: z.string().optional().describe("次动作按钮文字；不填不显示")
})
