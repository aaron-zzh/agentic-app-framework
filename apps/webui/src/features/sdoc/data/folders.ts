/**
 * 文件夹文档（本地数据）：种类 space、类型「文件夹」，完整文档。文件夹没有内容层，
 * 它的「内容」就是一个文档列表，用包含关系 contains 表达（有序的子文档 uid，子文档是独立文档）。
 * - 空间：导航「空间」引用它，包含模板、示例与下面四个文件夹；
 * - 模板：模板库列出的模板，以模板库视图打开；
 * - 示例：可直接体验的示例文档，如在线演示的示例演示；
 * - 组件文档、模块文档、类型文档：定义文档，分别包含全部组件定义、模块定义、类型定义；
 * - 数据文档：外壳、模块与视图读取的数据文档，如数字座舱、导航区、仪表盘、目录。
 * 类型文档是定义、不是数据，不放进数据文档。
 * 文件夹以纯文本视图打开，点击子文档进入下一层；模块文档与类型文档另有富文本内容（块），默认以富文本视图打开，
 * 其中的列表块分别标为卡片堆与翻转卡片。组织规则见 docs/design/sdoc/cockpit.md「文档组织规则」。
 *
 * @author AaronZZH & Kiro
 */

import { COCKPIT_STRUCTURE_UID } from "./cockpit"
import { DASHBOARD_DOC_UID, SDOC_DIR_UIDS, SDOC_FOLDER_UIDS, type SdocDocSummary } from "./fixtures"
import { SDOC_MODULE_DOCS } from "./module-defs"
import { COCKPIT_NAV_UID } from "./nav"
import { PRESENTATION_TEMPLATE_DOC, PRESENTATION_UIDS } from "./presentation"
import { SDOC_TEMPLATE_DOCS } from "./templates"
import { SDOC_TYPE_DOCS } from "./types"
import { SDOC_WIDGET_DOCS } from "./widget-defs"
import { WORKSPACE_DOC_UID } from "./workspace"

const DEFINED_AT = "2026-12-14T00:00:00Z"

export const SPACE_FOLDER_DOC: SdocDocSummary = {
  uid: SDOC_FOLDER_UIDS.space,
  shortCode: "space",
  title: "空间",
  kind: "space",
  typeName: "文件夹",
  icon: "globe",
  summary: "数字座舱的文档空间：组件、模块、类型三类定义文档与数据文档",
  tags: [],
  updatedAt: DEFINED_AT,
  views: ["text"],
  contains: [
    SDOC_FOLDER_UIDS.templates,
    SDOC_FOLDER_UIDS.examples,
    SDOC_FOLDER_UIDS.widgets,
    SDOC_FOLDER_UIDS.modules,
    SDOC_FOLDER_UIDS.types,
    SDOC_FOLDER_UIDS.data
  ]
}

export const EXAMPLES_FOLDER_DOC: SdocDocSummary = {
  uid: SDOC_FOLDER_UIDS.examples,
  shortCode: "examples",
  title: "示例",
  kind: "space",
  typeName: "文件夹",
  icon: "sparkles",
  summary: "可直接打开体验的示例文档，如在线演示的示例演示",
  tags: [],
  updatedAt: DEFINED_AT,
  views: ["text"],
  contains: [PRESENTATION_UIDS.sample]
}

/**
 * 模板：模板库列出的模板（可套用的与即将推出的），以模板库视图打开，按分类筛选、点「使用」新建文档。
 * 应用与应用结构也是模板，但不用来新建文档，不放进来。
 */
export const TEMPLATES_FOLDER_DOC: SdocDocSummary = {
  uid: SDOC_FOLDER_UIDS.templates,
  shortCode: "templates",
  title: "模板",
  kind: "space",
  typeName: "文件夹",
  icon: "layout-template",
  summary: "从模板新建文档：项目管理、办公、演示、教学、数据、思维等分类",
  tags: [],
  updatedAt: DEFINED_AT,
  views: ["template-gallery", "text"],
  defaultView: "template-gallery",
  contains: [PRESENTATION_TEMPLATE_DOC.uid, ...SDOC_TEMPLATE_DOCS.map((doc) => doc.uid)]
}

export const WIDGETS_FOLDER_DOC: SdocDocSummary = {
  uid: SDOC_FOLDER_UIDS.widgets,
  shortCode: "widgets",
  title: "组件文档",
  kind: "space",
  typeName: "文件夹",
  icon: "shapes",
  summary: "语义组件的定义文档：基础组件与由 DSL 定义的组件",
  tags: [],
  updatedAt: DEFINED_AT,
  views: ["text"],
  contains: SDOC_WIDGET_DOCS.map((doc) => doc.uid)
}

export const MODULES_FOLDER_DOC: SdocDocSummary = {
  uid: SDOC_FOLDER_UIDS.modules,
  shortCode: "modules",
  title: "模块文档",
  kind: "space",
  typeName: "文件夹",
  icon: "layout-template",
  summary: "数字座舱各高级模块的定义文档：外壳、导航模块、工作区、工具箱……",
  tags: [],
  updatedAt: DEFINED_AT,
  views: ["rich-text", "card-stack", "card-flip", "text", "source"],
  defaultView: "rich-text",
  // 富文本：一段说明，模块列表以卡片堆呈现；第二页用默认列表
  content: {
    blocks: [
      {
        id: "intro",
        kind: "text",
        text: "**模块**是挂在外壳插槽里的高级组件，由代码实现。定义文档只描述对外契约：所属部分、属性、读哪些文档、发哪些命令。\n\n拖走顶部卡片换下一张，点卡片看详情，详情里点「打开」进入模块定义。"
      },
      { id: "modules", kind: "list", title: "全部模块", view: "card-stack", from: "contains" },
      { id: "page-2", kind: "page", title: "清单" },
      { id: "modules-plain", kind: "list", title: "模块清单（默认列表）", from: "contains" }
    ]
  },
  contains: SDOC_MODULE_DOCS.map((doc) => doc.uid)
}

export const TYPES_FOLDER_DOC: SdocDocSummary = {
  uid: SDOC_FOLDER_UIDS.types,
  shortCode: "types",
  title: "类型文档",
  kind: "space",
  typeName: "文件夹",
  icon: "tags",
  summary: "业务类型的定义文档：一类文档的基础种类、内容与视图层形状、可用视图",
  tags: [],
  updatedAt: DEFINED_AT,
  // 富文本视图逐块呈现内容；翻转卡片视图把列表条目整页展示为卡片
  views: ["rich-text", "card-flip", "card-stack", "text", "source"],
  defaultView: "rich-text",
  // 内容层只放块：列表块取本文件夹包含的类型文档，并标记用翻转卡片呈现；page 块分出第二页
  content: {
    blocks: [
      {
        id: "intro",
        kind: "text",
        text: "**类型**定义一类文档：基础种类、内容层与视图层的形状、可用视图。\n\n卡片可拖动或点击翻面，背面点「打开」进入类型定义。"
      },
      { id: "types", kind: "list", title: "全部类型", view: "card-flip", from: "contains" },
      { id: "page-2", kind: "page", title: "说明" },
      {
        id: "rule",
        kind: "text",
        text: "- 类型是**文档**的类型，不是模块的类型\n- 内置类型由代码中的 `zod` 生成，在源码视图中只读"
      },
      { id: "types-plain", kind: "list", title: "类型清单（默认列表）", from: "contains" }
    ]
  },
  contains: SDOC_TYPE_DOCS.map((doc) => doc.uid)
}

export const DATA_FOLDER_DOC: SdocDocSummary = {
  uid: SDOC_FOLDER_UIDS.data,
  shortCode: "data",
  title: "数据文档",
  kind: "space",
  typeName: "文件夹",
  icon: "inbox",
  summary: "外壳、模块与视图读取的数据文档：数字座舱、导航区、仪表盘与各目录",
  tags: [],
  updatedAt: DEFINED_AT,
  views: ["text"],
  contains: [
    COCKPIT_STRUCTURE_UID,
    COCKPIT_NAV_UID,
    WORKSPACE_DOC_UID,
    DASHBOARD_DOC_UID,
    ...Object.values(SDOC_DIR_UIDS)
  ]
}

export const SDOC_FOLDER_DOCS: SdocDocSummary[] = [
  SPACE_FOLDER_DOC,
  TEMPLATES_FOLDER_DOC,
  EXAMPLES_FOLDER_DOC,
  WIDGETS_FOLDER_DOC,
  MODULES_FOLDER_DOC,
  TYPES_FOLDER_DOC,
  DATA_FOLDER_DOC
]
