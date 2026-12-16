/**
 * sense.lightbox-grid 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 * 在分页视图中，节点绑定一个 section 单元，图片取自它的 image 子单元（地址经宿主解析，尺寸在加载后读出）。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const lightboxImageSchema = z.object({
  src: z.string().describe("图片地址"),
  alt: z.string().describe("替代文字"),
  width: z.number().positive().describe("原始宽度"),
  height: z.number().positive().describe("原始高度"),
  caption: z.string().optional().describe("查看时显示在下方的说明")
})

export const lightboxGridPropsSchema = z.object({
  images: z.array(lightboxImageSchema).default([]).describe("图片：第一张占两行两列")
})
