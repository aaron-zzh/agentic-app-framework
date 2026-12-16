/**
 * 分页视图节点组件与分页播放器的属性 schema（zod 源头），组件定义文档中的 props 由它们生成。
 * 节点的位置、样式、时间与动效是分页视图数据（见 core/model/paged-view.schema.ts），不在组件属性里。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const pdfPagePropsSchema = z.object({
  page: z.number().int().positive().default(1).describe("PDF 的第几页，从 1 开始")
})

export const pagedTextPropsSchema = z.object({}).describe("文字的样式在节点的 style 中")

export const pagedImagePropsSchema = z.object({
  fit: z.enum(["contain", "cover"]).default("contain").describe("等比放入或铺满")
})

export const captionPropsSchema = z.object({}).describe("字幕样式由模板的节点 style 决定")

export const avatarPropsSchema = z.object({
  shape: z.literal("circle").default("circle").describe("画面形状"),
  digitalHumanId: z.string().optional().describe("数字人；不写时用当前助理关联的数字人")
})

export const pagedPlayerPropsSchema = z.object({
  controls: z.boolean().default(true).describe("显示播放控件；逐帧渲染时关闭")
})
