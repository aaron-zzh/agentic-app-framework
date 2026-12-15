/**
 * sense.value 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { semantic } from "../../runtime/semantics"

export const valuePropsSchema = z.object({
  label: z.string().default("").describe("值前的说明"),
  value: z
    .unknown()
    .optional()
    .meta(semantic(["quantity", "ratio", "text"], "要显示的单个值，按文本显示；通常绑定数据")),
  empty: z.string().default("—").describe("值为空时显示的文字")
})
