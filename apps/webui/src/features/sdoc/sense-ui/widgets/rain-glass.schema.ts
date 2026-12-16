/**
 * sense.rain-glass 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const rainGlassPropsSchema = z.object({
  src: z.string().describe("窗外的景：图片地址，须同源或带 CORS 头（WebGL 要读像素）"),
  rain: z.number().min(0).max(1).default(0.6).describe("雨量：0 为零星几滴，1 为大雨"),
  fog: z.string().default("#14181b").describe("玻璃上雾气的颜色，任意 CSS 颜色"),
  interactive: z.boolean().default(true).describe("拖动是否擦去雾气与水滴")
})

export type RainGlassProps = z.input<typeof rainGlassPropsSchema>
