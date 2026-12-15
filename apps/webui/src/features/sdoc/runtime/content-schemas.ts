/**
 * 业务类型的内容 schema（zod 源头）：应用结构、导航、目录、仪表盘。
 * 同一份 zod 用于四处：类型文档（data/types.ts）中的 JSON Schema、源码视图保存时的校验、
 * 模块读取数据文档时的校验、代码中的类型（runtime/structure.ts 从这里推导）。
 * 本文件只依赖 zod，不依赖其他运行时代码，避免循环引用。
 * 规则见 docs/design/sdoc/cockpit.md「文档组织规则」。
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"
import { docRef } from "../sense-ui/schema"

/** 目录文档可列出的分区：apps 为应用文档，system 为座舱自身的定义文档 */
export const SDOC_LIST_SECTIONS = [
  "spaces",
  "recent",
  "tags",
  "favorites",
  "inbox",
  "trash",
  "apps",
  "system"
] as const

// ─── 应用结构 ───

/** 外壳插槽：顶栏、导航、导航二级面板同属导航区（二级面板为弹出的滚动列表）；panel 为主区域下方的底栏 */
export const slotKeySchema = z.enum([
  "topbar",
  "nav",
  "navPanel",
  "main",
  "aside",
  "panel",
  "overlay"
])

/** 可拖动调整大小的区域 */
export const regionKeySchema = z.enum(["aside", "panel"])

/** 区域尺寸：px 或 %，如 288px、50% */
export const regionSizeSchema = z.object({
  defaultSize: z.string().describe("默认大小"),
  minSize: z.string().describe("最小"),
  maxSize: z.string().describe("最大")
})

/** 挂在插槽上的模块节点 */
export const moduleNodeSchema = z.object({
  id: z.string().describe("节点 ID，在结构文档内唯一"),
  module: z.string().describe("模块键，对应模块定义文档与注册的实现"),
  props: z
    .record(z.string(), z.unknown())
    .optional()
    .describe("注入模块的属性，按模块定义的 props schema 解释")
})

/** 应用结构（类型「应用结构」）的内容层 */
export const appStructureContentSchema = z.object({
  slots: z
    .partialRecord(slotKeySchema, z.array(moduleNodeSchema))
    .describe("各插槽按顺序挂载的模块"),
  regions: z
    .partialRecord(regionKeySchema, regionSizeSchema)
    .optional()
    .describe("可调整区域的默认大小与范围；未写的区域用外壳默认值")
})

// ─── 导航 ───

/**
 * 导航项：ref 引用一份文档（目录在二级面板弹出列表，已上线的应用跳转，其他在焦点画板打开），
 * 或 command 为一条命令（shell.contacts 弹出联系人面板，其余经命令总线投递）；两者恰有一个。
 * label 与 icon 不写时取被引文档的标题与图标。
 */
export const navEntrySchema = z
  .object({
    key: z.string().describe("导航项键，组内唯一"),
    ref: docRef("引用的文档").optional(),
    command: z.string().optional().describe("命令名，如 shell.contacts"),
    label: z.string().optional().describe("名称；不写取被引文档的标题"),
    icon: z.string().optional().describe("lucide 图标名；不写取被引文档的图标")
  })
  .refine((entry) => (entry.ref === undefined) !== (entry.command === undefined), {
    message: "ref 与 command 须恰有一个"
  })

export const navGroupSchema = z.object({
  key: z.string().describe("分组键"),
  style: z
    .enum(["icon", "section", "footer"])
    .describe("icon 只显示图标（品牌下方一行），section 为分组项，footer 固定在底部"),
  items: z.array(navEntrySchema).describe("导航项")
})

/** 导航（类型「导航」）的内容层：品牌标题与分组 */
export const navDocContentSchema = z.object({
  title: z.string().describe("品牌旁的标题"),
  groups: z.array(navGroupSchema).describe("分组，按顺序渲染；footer 组固定在底部")
})

export type NavEntry = z.output<typeof navEntrySchema>
export type NavGroup = z.output<typeof navGroupSchema>
export type NavDocContent = z.output<typeof navDocContentSchema>

/** 工作区（类型「工作区」）的内容层：画板如何排列由视图决定（bento 自由排列、panels 分栏），排布本身是外壳界面状态 */
export const workspaceContentSchema = z.object({
  welcomeDocUid: docRef("工作区为空时打开的欢迎文档").optional()
})
export type WorkspaceContent = z.output<typeof workspaceContentSchema>

// ─── 块与分页 ───

/** 条目：列表块与条目列表组件的一项 */
export const listItemSchema = z.object({
  key: z.string().describe("条目键，列表内唯一"),
  title: z.string().describe("标题"),
  subtitle: z.string().optional().describe("副标题，如类型"),
  description: z.string().optional().describe("说明"),
  icon: z.string().optional().describe("lucide 图标名"),
  ref: docRef("条目引用的文档，点击时打开").optional()
})

const blockId = z.string().describe("块 ID，文档内唯一")

/**
 * 文档内容的块：按顺序排列，富文本视图把它们排成一篇富文本；page 块是分页符（之后的块属于新的一页）。
 * 文字块的 text 是 Markdown（GFM），支持粗体、斜体、代码、链接、列表、表格。
 * 列表块可标记视图种类（view，如 card-flip），画板引擎按该视图的列表渲染器呈现这一块；不写用默认列表。
 * 列表的条目写在 items，或由 from: "contains" 取本文档包含的子文档。
 */
export const blockSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    id: blockId,
    text: z.string().describe("一段富文本，Markdown（GFM）")
  }),
  z.object({
    kind: z.literal("list"),
    id: blockId,
    title: z.string().optional().describe("列表标题"),
    view: z.string().optional().describe("视图种类，如 card-flip；不写用默认列表"),
    items: z.array(listItemSchema).optional().describe("条目"),
    from: z.literal("contains").optional().describe("取本文档包含的子文档作为条目")
  }),
  z.object({ kind: z.literal("page"), id: blockId, title: z.string().describe("新一页的标题") })
])

/** 文档的块列表：富文本视图逐块呈现，遇到 page 块分页 */
export const blocksSchema = z.array(blockSchema)

export type ListItem = z.output<typeof listItemSchema>
export type Block = z.output<typeof blockSchema>

// ─── 文件夹 ───

/** 文件夹（类型「文件夹」）：文档列表是包含关系 contains，不在内容里；内容层可选，只放块（说明、列表视图等） */
export const folderContentSchema = z
  .object({
    blocks: blocksSchema.optional().describe("块：说明文字、列表（可标视图种类）、分页符")
  })
  .optional()
  .describe("文件夹的子文档由包含关系 contains 列出；内容层只放块")

// ─── 目录 ───

/** 目录（类型「目录」）的内容层：一个查询，打开时列出结果（类似 Linux 中目录也是文件，只是内容不同） */
export const directoryContentSchema = z.object({
  list: z.object({ section: z.enum(SDOC_LIST_SECTIONS).describe("列出哪个分区") }),
  note: z.string().optional().describe("列表上方的说明")
})

// ─── 仪表盘 ───

/** 仪表盘（类型「仪表盘」）的内容层：组件树绑定的数据，形状由组件树决定 */
export const dashboardContentSchema = z
  .record(z.string(), z.unknown())
  .describe("组件树经 /content 绑定的数据")

/** 仪表盘的视图层：widgets 视图的布局是组件树（根节点有 widget 键） */
export const dashboardLayoutsSchema = z.object({
  widgets: z
    .custom<Record<string, unknown>>(
      (value) =>
        typeof value === "object" &&
        value !== null &&
        typeof (value as { widget?: unknown }).widget === "string",
      "须为组件树，根节点要有 widget 键"
    )
    .describe("组件树")
})
