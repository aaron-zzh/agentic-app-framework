/**
 * 类型文档（本地数据）：每份定义一类业务文档（kind 为 type，类型「类型」），完整文档。
 * 内容是该类文档的基础种类、内容层与视图层的 JSON Schema、视图种类；schema 由 runtime/content-schemas.ts 的 zod 生成，
 * 保存这类文档时也按同一份 zod 校验（SDOC_TYPE_SCHEMAS）。
 * 「模块」「组件」这两类定义文档的形状暂由定义文档标准与代码校验，尚未写成类型文档。
 * 组织规则见 docs/design/sdoc/cockpit.md「文档组织规则」。
 *
 * @author AaronZZH & Kiro
 */

import type { z } from "zod"
import {
  appStructureContentSchema,
  dashboardContentSchema,
  dashboardLayoutsSchema,
  directoryContentSchema,
  docTemplateContentSchema,
  folderContentSchema,
  navDocContentSchema,
  pluginContentSchema,
  presentationContentSchema,
  presentationLayoutsSchema,
  viewDefContentSchema,
  workspaceContentSchema
} from "../runtime/content-schemas"
import type { TypeDefContent } from "../runtime/structure"
import { contentSchema } from "../sense-ui/core/schema"
import { guideContentSchema } from "../sense-ui/widgets/guide-layer.schema"
import type { SdocDocSummary } from "./fixtures"

/** 一个业务类型的 zod：内容层必有，视图层可选 */
export interface TypeSchemas {
  content: z.ZodType
  layouts?: z.ZodType
}

interface TypeDef {
  uid: string
  shortCode: string
  typeName: string
  summary: string
  baseKind: string
  views: string[]
  schemas: TypeSchemas
}

const TYPE_DEFS: TypeDef[] = [
  {
    uid: "0193f000-0000-7000-8000-00000000f001",
    shortCode: "t-struct",
    typeName: "应用结构",
    summary: "描述一个外壳：各插槽挂载的模块与可调整区域的大小，如数字座舱",
    baseKind: "template",
    views: ["text", "source"],
    schemas: { content: appStructureContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f002",
    shortCode: "t-nav",
    typeName: "导航",
    summary: "导航区的数据：品牌标题与分组，每个导航项引用一份文档或一条命令，如数字座舱的导航区",
    baseKind: "document",
    views: ["nav-preview", "text", "source"],
    schemas: { content: navDocContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f003",
    shortCode: "t-dir",
    typeName: "目录",
    summary: "一个查询：打开时在导航二级面板或画板列出结果，如最近、收藏、设置",
    baseKind: "document",
    views: ["list", "text", "source"],
    schemas: { content: directoryContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f005",
    shortCode: "t-folder",
    typeName: "文件夹",
    summary:
      "一组文档：子文档由包含关系 contains 列出；内容层可选，只放块（说明、列表、分页），如空间、类型文档",
    baseKind: "space",
    views: ["text", "rich-text", "card-flip", "card-stack", "template-gallery", "source"],
    schemas: { content: folderContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f004",
    shortCode: "t-dash",
    typeName: "仪表盘",
    summary: "由组件树组成的看板：内容层放组件绑定的数据，视图层 widgets 放组件树",
    baseKind: "document",
    views: ["widgets", "text", "source"],
    schemas: { content: dashboardContentSchema, layouts: dashboardLayoutsSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f006",
    shortCode: "t-workspace",
    typeName: "工作区",
    summary:
      "主区域的画板：视图决定画板如何排列（bento 自由排列、panels 分栏）；内容放欢迎文档，画板排布是外壳界面状态，如数字座舱的工作区",
    baseKind: "document",
    views: ["bento", "panels", "text", "source"],
    schemas: { content: workspaceContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f007",
    shortCode: "t-guide",
    typeName: "向导",
    summary:
      "一组引导步骤：每步按锚点突出界面上的一处并附说明，由引导层逐步呈现，如数字座舱的新手向导",
    baseKind: "document",
    views: ["text", "source"],
    schemas: { content: guideContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f008",
    shortCode: "t-presentation",
    typeName: "演示",
    summary:
      "一份可播放的分页演示：内容层是章节、PDF、文字与讲稿配音单元，视图层 layouts.paged 是分页数据（页、图层、节点、时间与动效），如导入的 PDF 课件",
    baseKind: "document",
    views: ["paged", "outline", "video", "text", "source"],
    schemas: { content: presentationContentSchema, layouts: presentationLayoutsSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f009",
    shortCode: "t-presentation-template",
    typeName: "演示模板",
    summary:
      "演示的版式：结构与演示相同，单元带 slot、数据为空；每页是一个版式（封面、PDF 页、图文），导入或新建演示时套用",
    baseKind: "template",
    views: ["paged", "text", "source"],
    schemas: { content: presentationContentSchema, layouts: presentationLayoutsSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f00a",
    shortCode: "t-plugin",
    typeName: "插件",
    summary: "打包模块、组件、命令与读取器，由应用或模板启用，如在线演示的导入、剪辑、录制",
    baseKind: "plugin",
    views: ["text", "source"],
    schemas: { content: pluginContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f00b",
    shortCode: "t-view",
    typeName: "视图",
    summary:
      "视图种类的定义：类别、渲染器、是否有时间线、可用组件与视图数据的 schema；不存任何文档的视图数据",
    baseKind: "widget",
    views: ["text", "source"],
    schemas: { content: viewDefContentSchema }
  },
  {
    uid: "0193f000-0000-7000-8000-00000000f00c",
    shortCode: "t-doc-template",
    typeName: "文档模板",
    summary:
      "富文本文档的模板：内容层是块，套用时复制进一份新的普通文档；元数据写分类与套用结果，如一页纸项目管理、会议记录",
    baseKind: "template",
    views: ["rich-text", "text", "source"],
    schemas: { content: docTemplateContentSchema }
  }
]

/** 业务类型名 → zod，保存这类文档时按它校验 */
export const SDOC_TYPE_SCHEMAS: ReadonlyMap<string, TypeSchemas> = new Map(
  TYPE_DEFS.map((def) => [def.typeName, def.schemas])
)

/** 类型文档：元数据固定为 type / 类型，内容由 zod 生成 */
export const SDOC_TYPE_DOCS: SdocDocSummary[] = TYPE_DEFS.map((def) => {
  const content: TypeDefContent = {
    typeName: def.typeName,
    baseKind: def.baseKind,
    contentSchema: contentSchema(def.schemas.content),
    views: def.views
  }
  if (def.schemas.layouts) content.layoutsSchema = contentSchema(def.schemas.layouts)
  return {
    uid: def.uid,
    shortCode: def.shortCode,
    title: def.typeName,
    kind: "type",
    typeName: "类型",
    icon: "shapes",
    summary: def.summary,
    tags: [],
    updatedAt: "2026-12-14T00:00:00Z",
    // 类型文档由 zod 生成：源码视图可查看，保存会被拒绝
    views: ["text", "source"],
    defaultView: "text",
    content
  }
})
