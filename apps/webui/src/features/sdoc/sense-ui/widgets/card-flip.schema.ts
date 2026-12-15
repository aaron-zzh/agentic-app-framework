/**
 * sense.card-flip 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { listItemSchema } from "../../runtime/content-schemas"
import { semantic } from "../../runtime/semantics"

export const cardFlipPropsSchema = z.object({
  items: z
    .array(listItemSchema)
    .default([])
    .meta({
      ...semantic("item-list", "条目：正面显示图标、标题与副标题，背面显示说明"),
      // 适合的条目数：一屏能浏览的数量，更多时用列表或分页
      "x-fit": { minItems: 1, maxItems: 24 }
    })
})
