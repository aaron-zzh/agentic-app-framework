/**
 * sense.container 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 * 与组件实现分文件，定义文档的数据层不需要引入 React 组件。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { docRef } from "../core/schema"

export const containerPropsSchema = z.object({
  as: z
    .enum(["section", "aside", "nav", "div", "li"])
    .default("section")
    .describe("渲染为哪种元素"),
  contexts: z
    .array(z.string())
    .describe("本容器的上下文键，从具体到一般，如 kind:space、doc、board、region:nav"),
  boardId: z.string().optional().describe("所在画板，环形菜单的指令投递到该画板"),
  docUid: docRef("对应的文档").optional(),
  anchor: z
    .string()
    .optional()
    .describe("锚点名称：登记后可被引导层突出（向导步骤与标记按它定位），如 nav、workspace")
})
