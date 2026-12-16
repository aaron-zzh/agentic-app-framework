/**
 * sense.three-scene 的属性 schema（zod 源头），组件定义文档中的 props 由它生成。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const threeScenePropsSchema = z.object({
  preset: z
    .enum(["boxes", "birds"])
    .describe(
      "内置场景：boxes 为四个旋转方块（点击放大、悬停变色），birds 为一群播放动画的飞鸟模型"
    ),
  models: z
    .array(z.string())
    .default([])
    .describe("场景用到的模型地址（birds 依次为鹳、鹦鹉、火烈鸟的 glb），经宿主的素材解析取得 URL"),
  count: z.number().int().min(1).max(30).default(10).describe("birds 的数量"),
  controls: z.boolean().default(true).describe("是否可拖动旋转、滚轮缩放视角")
})

export type ThreeSceneProps = z.input<typeof threeScenePropsSchema>
