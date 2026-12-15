/**
 * 条目：条目列表类组件（翻转卡片、卡片堆、选项列表等）展示的一项，也是文档中列表块的条目形状。
 * 语义类型 item-list 的元素即为它。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { docRef } from "./schema"

export const listItemSchema = z.object({
  key: z.string().describe("条目键，列表内唯一"),
  title: z.string().describe("标题"),
  subtitle: z.string().optional().describe("副标题"),
  description: z.string().optional().describe("说明"),
  icon: z.string().optional().describe("lucide 图标名"),
  ref: docRef("条目引用的文档，点击时打开").optional()
})

export type ListItem = z.output<typeof listItemSchema>
