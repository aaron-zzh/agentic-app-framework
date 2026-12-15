/**
 * sense.option-list 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { semantic } from "../../runtime/semantics"

export const optionItemSchema = z.object({
  value: z.string().describe("选项的值"),
  label: z.string().describe("显示名")
})

export const optionListPropsSchema = z.object({
  items: z
    .array(optionItemSchema)
    .default([])
    .meta({
      ...semantic("choice-list", "选项；通常绑定文档内容层，如 /content/subjects"),
      // 适合的选项数：少于 2 个不必选择，多于 8 个应换成可搜索的列表
      "x-fit": { minItems: 2, maxItems: 8 }
    }),
  selected: z
    .string()
    .nullable()
    .optional()
    .describe("当前选中的值；通常绑定交互状态，如 /state/subject")
})
