/**
 * 分页视图的 zod 源头（见 docs/design/sdoc/presentation.md「分页视图」）：页 → 图层 → 节点，
 * 节点记位置、时间与动效；视图级轨道横跨全片。时间用毫秒数，相对本页开始（轨道上为全片时间）；
 * 锚定字幕句的时间引用以后加入。以后原样迁入 @aaf/sense-ui 的 core/model。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const ENTER_PRESETS = ["fade-in", "fly-in", "zoom-in", "wipe-in"] as const
export const EMPHASIS_PRESETS = ["pulse", "grow"] as const
export const EXIT_PRESETS = ["fade-out", "fly-out"] as const
export const TRANSITION_PRESETS = ["none", "fade", "push", "zoom"] as const

export const directionSchema = z.enum(["left", "right", "up", "down"])

export const frameSchema = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })

export const nodeStyleSchema = z.object({
  font: z.enum(["heading", "body"]).optional(),
  size: z.number().positive().optional(),
  weight: z.union([z.literal(400), z.literal(600), z.literal(700)]).optional(),
  color: z.string().optional(),
  align: z.enum(["left", "center", "right"]).optional(),
  radius: z.number().nonnegative().optional(),
  opacity: z.number().min(0).max(1).optional()
})

/** 动效：start 为相对节点出现时间的延迟（毫秒） */
function motionSchema<T extends readonly [string, ...string[]]>(presets: T) {
  return z.object({
    preset: z.enum(presets),
    start: z.number().nonnegative().default(0),
    durationMs: z.number().positive(),
    params: z.object({ direction: directionSchema.optional() }).optional()
  })
}

export const transitionSchema = z.object({
  preset: z.enum(TRANSITION_PRESETS),
  durationMs: z.number().nonnegative(),
  params: z.object({ direction: directionSchema.optional() }).optional()
})

export const pageNodeSchema = z.object({
  id: z.string(),
  widget: z.string().describe("组件键，如 text、image、pdf-page、caption、avatar"),
  bind: z.string().optional().describe("绑定的内容单元；缺省为视图装饰"),
  props: z.record(z.string(), z.unknown()).optional(),
  style: nodeStyleSchema.optional(),
  frame: frameSchema,
  timing: z.object({ start: z.number().nonnegative(), end: z.number().optional() }).optional(),
  motion: z
    .object({
      enter: motionSchema(ENTER_PRESETS).optional(),
      emphasis: motionSchema(EMPHASIS_PRESETS).optional(),
      exit: motionSchema(EXIT_PRESETS).optional()
    })
    .optional()
})

export const layerSchema = z.object({
  id: z.string(),
  name: z.string(),
  hidden: z.boolean().optional(),
  nodes: z.array(pageNodeSchema).max(80)
})

export const backgroundSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("color"), color: z.string() }),
  z.object({ kind: z.literal("image"), bind: z.string(), fit: z.enum(["contain", "cover"]) }),
  z.object({ kind: z.literal("pdf-page"), bind: z.string(), page: z.number().int().positive() })
])

export const pageSchema = z.object({
  id: z.string(),
  source: z.string().optional().describe("本页呈现的页单元（section）"),
  background: backgroundSchema,
  duration: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("narration") }),
    z.object({ mode: z.literal("manual"), ms: z.number().positive() })
  ]),
  narration: z.string().optional().describe("本页配音单元"),
  transition: transitionSchema.optional(),
  layers: z.array(layerSchema)
})

export const pagedViewSchema = z.object({
  design: z
    .object({
      width: z.number().int().min(320).max(3840),
      height: z.number().int().min(320).max(3840)
    })
    .describe(
      "设计尺寸：标准为 16:9（1920×1080）或 9:16（1080×1920），导入 PDF 时可跟随 PDF 页面比例；创建后不可改"
    ),
  pages: z.array(pageSchema).min(1).max(100),
  tracks: z.array(layerSchema).optional().describe("视图级轨道：横跨全片，节点时间为全片时间")
})

export type Frame = z.output<typeof frameSchema>
export type NodeStyle = z.output<typeof nodeStyleSchema>
export type PageNode = z.output<typeof pageNodeSchema>
export type Layer = z.output<typeof layerSchema>
export type Background = z.output<typeof backgroundSchema>
export type Page = z.output<typeof pageSchema>
export type PagedView = z.output<typeof pagedViewSchema>
export type Transition = z.output<typeof transitionSchema>
export type Direction = z.output<typeof directionSchema>
