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

/** 课程设定（AAF-144 #14414）：存在演示内容根 section 的 data.course，后端规范化后写入；空值不写 */
export const courseSettingsSchema = z.object({
  audience: z.string().optional().describe("受众"),
  pageSeconds: z.number().int().optional().describe("单页目标时长（秒），未设按 40"),
  style: z.string().optional().describe("风格"),
  digitalHumanId: z.string().optional().describe("讲解数字人 id"),
  voice: z.string().optional().describe("配音音色"),
  rate: z.number().optional().describe("配音语速 0.5～2.0，未设按 1.0"),
  instruction: z.string().optional().describe("其他要求，至多 500 字"),
  avatarEnabled: z
    .boolean()
    .optional()
    .describe(
      "生成数字人（12-20，按需、默认关闭）：true 时「生成视频」串联数字人、界面显示数字人；不影响讲稿"
    )
})

/** 课件大纲（AAF-144 #14415）：存在演示内容根 section 的 data.outline，由大纲任务生成；页序从 0 起 */
export const outlineSchema = z.object({
  status: z
    .enum(["draft", "approved"])
    .describe("draft 为待确认，approved 为老师已确认；改任何一项回到 draft"),
  inputHash: z
    .string()
    .optional()
    .describe("生成时的输入哈希：页文字 + 课程设定 + 技能版本 + 附加要求"),
  chapters: z
    .array(z.object({ title: z.string(), pages: z.array(z.number().int().nonnegative()) }))
    .describe("章节，每页恰好属于一个章节"),
  pages: z
    .array(
      z.object({
        index: z.number().int().nonnegative(),
        goal: z.string().describe("本页目标，至多 40 字；可为空"),
        points: z.array(z.string()).describe("要点，至多 4 条"),
        seconds: z.number().int().positive().describe("建议时长（秒）")
      })
    )
    .describe("每页的目标、要点与建议时长")
})

/** 讲稿风险中由 AI 标记的四类（AAF-144 #14416）；超时 OVERTIME 不存储，读时按字数推算（见 presentation/review.ts） */
export const TRANSCRIPT_RISK_CODES = ["FABRICATION", "UNREADABLE", "JARGON", "ABRUPT"] as const

export const transcriptRiskSchema = z.object({
  code: z
    .enum(TRANSCRIPT_RISK_CODES)
    .describe("FABRICATION 疑似编造，UNREADABLE 页面不清，JARGON 术语未解释，ABRUPT 衔接突兀"),
  note: z.string().describe("风险说明，至多 40 字")
})

/** 讲稿审核状态（AAF-144 #14416）：通过绑定当时的讲稿哈希，讲稿改了即视为未通过；AI 重新生成讲稿后回到 pending */
export const transcriptReviewSchema = z.object({
  status: z.enum(["pending", "approved"]),
  transcriptHash: z
    .string()
    .optional()
    .describe("通过时讲稿的哈希：去首尾空白后 UTF-8 的 SHA-256，小写十六进制 64 位"),
  by: fileIdSchema
    .optional()
    .describe("通过人的用户 id；一键生成自动通过时为字符串 auto（AAF-144 #14419）"),
  at: z.string().optional().describe("通过时间，ISO 8601")
})

export const sectionDataSchema = z.object({
  title: z.string().optional(),
  course: courseSettingsSchema
    .optional()
    .catch(undefined)
    .describe("课程设定，只在内容根上；形状不合法时视为未设，不影响整份文档"),
  outline: outlineSchema
    .optional()
    .catch(undefined)
    .describe("课件大纲，只在内容根上；形状不合法时视为没有大纲，不影响整份文档")
})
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
      promptVersion: z.string().optional(),
      risks: z
        .array(transcriptRiskSchema)
        .optional()
        .catch(undefined)
        .describe("AI 自检标记的风险；形状不合法时视为没有")
    })
    .optional()
    .describe("讲稿来源：ai 为起草任务生成，manual 为用户手改（不被自动覆盖）"),
  review: transcriptReviewSchema
    .optional()
    .catch(undefined)
    .describe("讲稿审核状态；形状不合法时视为未审核，不影响整份文档"),
  audioHash: z.string().optional().describe("整页音频的哈希"),
  audioStale: z
    .boolean()
    .optional()
    .describe(
      "整页配音待更新（AAF-145，12-20 确认）：时间线改了停顿或尾部停顿后置 true，画板仍播旧音频；重新配音后去掉"
    ),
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

/** 逐项校验的数组：不是数组时为空，只丢弃不合法的项，不因一项不合法清空整个数组 */
function tolerantArray<T extends z.ZodType>(item: T) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((items) =>
      items.flatMap((value) => {
        const parsed = item.safeParse(value)
        return parsed.success ? [parsed.data] : []
      })
    )
}

/**
 * AI 解读本页（AAF-145 #14506）：页 section 下 semantic = annotation、data.kind = insight 的子单元，由解读任务生成或老师改写；
 * 不是页上内容，不参与页文字、导出与字幕。各字段形状不合法时取默认值（要点、术语逐项丢弃不合法的项），不影响整份文档；
 * 未登记到 UNIT_DATA_SCHEMAS，读取时用 unitData(layer, id, pageInsightSchema)。
 */
export const pageInsightSchema = z.object({
  kind: z.literal("insight"),
  source: z
    .enum(["ai", "manual"])
    .catch("ai")
    .describe("ai 为解读任务生成；manual 为老师改过（任务不再自动覆盖，除非强制）"),
  summary: z.string().catch("").describe("本页讲了什么，至多 120 字"),
  points: tolerantArray(z.string()).describe("要点，至多 5 条，每条至多 30 字"),
  terms: tolerantArray(z.object({ term: z.string(), explain: z.string() })).describe(
    "术语与解释，至多 5 个，解释至多 40 字"
  ),
  inputHash: z
    .string()
    .optional()
    .catch(undefined)
    .describe("生成时的输入哈希：页文字 + 讲稿 + 课程设定 + 本页大纲 + 技能版本"),
  generatedAt: z.string().optional().catch(undefined).describe("生成时间，ISO 8601")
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
export type CourseSettings = z.output<typeof courseSettingsSchema>
export type CourseOutline = z.output<typeof outlineSchema>
export type TranscriptRisk = z.output<typeof transcriptRiskSchema>
export type TranscriptRiskCode = (typeof TRANSCRIPT_RISK_CODES)[number]
export type TranscriptReview = z.output<typeof transcriptReviewSchema>
export type PageInsight = z.output<typeof pageInsightSchema>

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
