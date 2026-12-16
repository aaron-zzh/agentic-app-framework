/**
 * sense.pull-cord 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const pullCordPropsSchema = z.object({
  checked: z.boolean().optional().describe("受控的开关状态"),
  defaultChecked: z.boolean().default(true).describe("非受控时的初始状态"),
  label: z.string().default("开关").describe("开关的无障碍名称与卡片文字"),
  bare: z
    .boolean()
    .default(false)
    .describe("悬挂样式：没有卡片底与文字，只有灯与绳，不挡住下面的内容")
})

export type PullCordProps = z.input<typeof pullCordPropsSchema>
