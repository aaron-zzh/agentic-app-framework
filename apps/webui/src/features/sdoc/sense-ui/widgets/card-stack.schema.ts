/**
 * sense.card-stack 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { listItemSchema } from "../../runtime/content-schemas"
import { semantic } from "../../runtime/semantics"

export const cardStackPropsSchema = z.object({
  items: z
    .array(listItemSchema)
    .default([])
    .meta({
      ...semantic("item-list", "条目：一张卡片一项，顶部卡片可拖走切换，点开看详情"),
      // 适合的条目数：逐张翻看的数量，太少不必叠放，太多翻起来慢
      "x-fit": { minItems: 2, maxItems: 30 }
    })
})
