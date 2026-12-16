/**
 * sense.carousel-cards 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 * 卡片封面可以是图片地址；宿主也可以直接传画好的封面（如分页播放器的页缩略图），那不属于可序列化属性。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const carouselCardSchema = z.object({
  id: z.string().describe("卡片 ID"),
  title: z.string().describe("标题"),
  subtitle: z.string().optional().describe("副标题：卡片转到正中时显示"),
  badge: z.string().optional().describe("封面左上角的标签"),
  image: z.string().optional().describe("封面图片地址")
})

export const carouselCardsPropsSchema = z.object({
  items: z.array(carouselCardSchema).default([]).describe("卡片"),
  active: z.number().int().min(0).optional().describe("选中的卡片序号：高亮并转到正中"),
  title: z.string().optional().describe("卡片带上方的标题"),
  cardWidth: z.number().int().min(80).max(480).default(176).describe("卡片宽（像素）"),
  aspect: z
    .number()
    .positive()
    .default(16 / 9)
    .describe("封面宽高比")
})
