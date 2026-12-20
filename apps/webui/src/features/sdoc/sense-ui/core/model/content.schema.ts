/**
 * 内容层的 zod 源头（文档模型草案的前端实现，见 docs/design/sdoc/sense-ui-tech.md「类型草案」与 presentation.md「内容层」）：
 * 单元树 + 关系，与视图无关；单元的 data 按语义类型校验。本期只实现在线演示用到的语义：
 * section、pdf、heading、text、image、narration。以后原样迁入 @aaf/sense-ui 的 core/model。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

/** 素材引用：URL 由宿主运行时解析，文档不存地址；local 只用于前端原型（浏览器本地），static 为站点静态文件，url 为外部地址（如 Markdown 中的网络图片） */
export const assetRefSchema = z.object({
  source: z.enum(["sys.file", "local", "static", "url"]).describe("素材来源"),
  id: z.string().describe("素材在来源中的标识：平台文件 ID、本地素材 ID、静态路径或外部地址"),
  hint: z.object({
    mediaType: z.enum(["image", "video", "audio", "model", "document"]),
    width: z.number().optional(),
    height: z.number().optional(),
    durationMs: z.number().optional()
  })
})

export const paragraphSchema = z.object({
  text: z.string(),
  level: z.number().int().min(0).optional().describe("列表层级，缺省为普通段落")
})

/** 平台文件 id：后端以数字写入，兼容字符串 */
const fileIdSchema = z.union([z.number(), z.string()])

/** 字级时间：位置为本句文本内的字符下标，时间相对本页开始（AAF-144） */
export const captionWordSchema = z.object({
  text: z.string(),
  beginIndex: z.number().int().nonnegative(),
  endIndex: z.number().int().nonnegative(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative()
})

/** 字幕句：id 全文档唯一，时间相对本页开始 */
export const captionCueSchema = z.object({
  id: z.string(),
  text: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  words: z.array(captionWordSchema).optional().describe("字级时间；音色不支持时省略"),
  audio: z
    .object({ fileId: fileIdSchema, hash: z.string(), durationMs: z.number().nonnegative() })
    .optional()
    .describe("句子音频，hash = 文本 + 音色 + 语速 + 模型"),
  pauseMs: z.number().nonnegative().optional().describe("本句之后的停顿")
})

export const sectionDataSchema = z.object({ title: z.string().optional() })
const pageSizeSchema = z.object({ width: z.number().positive(), height: z.number().positive() })
export const pdfDataSchema = z.object({
  asset: assetRefSchema,
  pageCount: z.number().int().positive(),
  pageSizes: z
    .array(pageSizeSchema)
    .min(1)
    .describe("每页的尺寸（PDF 点），按页序；页背景按本页尺寸等比放入，横页竖页混排也完整显示")
})

/** PDF 第 page 页（从 1 开始）的尺寸；越界时取第一页 */
export function pdfPageSize(pdf: z.output<typeof pdfDataSchema>, page: number) {
  return pdf.pageSizes[page - 1] ?? pdf.pageSizes[0] ?? { width: 1, height: 1 }
}
export const headingDataSchema = z.object({
  text: z.string(),
  level: z.number().int().min(1).max(6)
})
export const textDataSchema = z.object({ paragraphs: z.array(paragraphSchema) })
export const imageDataSchema = z.object({ asset: assetRefSchema, alt: z.string().optional() })
export const narrationDataSchema = z.object({
  audio: assetRefSchema.optional().describe("配音音频；没有时按估算时间播放"),
  transcript: z.string().describe("讲稿"),
  cues: z.array(captionCueSchema),
  timing: z
    .enum(["estimated", "audio"])
    .describe("句子时间的来源：estimated 按字数估算，audio 来自配音合成"),
  transcriptMeta: z
    .object({
      source: z.enum(["ai", "manual"]),
      inputHash: z.string().optional(),
      promptVersion: z.string().optional()
    })
    .optional()
    .describe("讲稿来源：ai 为起草任务生成，manual 为用户手改（不被自动覆盖）"),
  audioHash: z.string().optional().describe("整页音频的哈希"),
  voice: z
    .object({ voice: z.string(), rate: z.number(), model: z.string() })
    .optional()
    .describe("配音所用的音色、语速与模型"),
  avatar: z
    .object({
      digitalHumanId: fileIdSchema,
      audioHash: z.string(),
      stale: z.boolean(),
      segments: z.array(
        z.object({
          video: assetRefSchema.describe("口型视频：生成的段为平台文件，示例可为外部地址"),
          startMs: z.number().nonnegative(),
          endMs: z.number().nonnegative(),
          offsetMs: z
            .number()
            .describe("视频相对配音的偏移：为正时视频偏早，播放时推迟 offsetMs 开始（生成时测得）")
        })
      )
    })
    .optional()
    .describe("数字人口型视频：按生成时的整页音频分段；配音变了即过期")
})

/** 语义类型 → data 的 zod；未登记的语义不校验 data */
export const UNIT_DATA_SCHEMAS: Record<string, z.ZodType> = {
  section: sectionDataSchema,
  pdf: pdfDataSchema,
  heading: headingDataSchema,
  text: textDataSchema,
  image: imageDataSchema,
  narration: narrationDataSchema
}

export const contentUnitSchema = z
  .object({
    id: z.string(),
    semantic: z.string().describe("语义类型，如 section、pdf、text、narration"),
    data: z.record(z.string(), z.unknown()),
    children: z.array(z.string()).optional(),
    slot: z.string().optional().describe("来自模板的哪个槽")
  })
  .superRefine((unit, ctx) => {
    const schema = UNIT_DATA_SCHEMAS[unit.semantic]
    const parsed = schema?.safeParse(unit.data)
    if (parsed && !parsed.success) {
      ctx.addIssue({ code: "custom", message: `单元 ${unit.id}（${unit.semantic}）的 data 不合法` })
    }
  })

export const contentLayerSchema = z.object({
  root: z.string().describe("根单元 ID"),
  units: z.record(z.string(), contentUnitSchema),
  relations: z.array(z.record(z.string(), z.unknown())).default([])
})

export type AssetRef = z.output<typeof assetRefSchema>
export type CaptionCue = z.output<typeof captionCueSchema>
export type ContentUnit = z.output<typeof contentUnitSchema>
export type ContentLayer = z.output<typeof contentLayerSchema>
export type NarrationData = z.output<typeof narrationDataSchema>
export type PdfData = z.output<typeof pdfDataSchema>
export type TextData = z.output<typeof textDataSchema>
export type HeadingData = z.output<typeof headingDataSchema>
export type ImageData = z.output<typeof imageDataSchema>

/** 按语义取单元的 data，形状不合法时为 null */
export function unitData<T>(
  layer: ContentLayer,
  id: string | undefined,
  schema: z.ZodType<T>
): T | null {
  const unit = id ? layer.units[id] : undefined
  if (!unit) return null
  const parsed = schema.safeParse(unit.data)
  return parsed.success ? parsed.data : null
}
