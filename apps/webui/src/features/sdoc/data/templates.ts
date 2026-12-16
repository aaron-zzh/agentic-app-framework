/**
 * 模板库的内置模板（本地数据，设计见 docs/design/sdoc/document-engine.md「模板库」）：
 * - 模板分类：模板库按分类筛选；
 * - 文档模板（类型「文档模板」）：内容层是块，套用后新建一份富文本普通文档，如一页纸项目管理、OKR、会议记录、年终总结；
 * - 即将推出的模板：课程、表格、思维导图，模板库列出但不能使用（对应的类型与视图尚未实现）。
 * 演示模板在 data/presentation.ts，也在模板库中列出。模板库列出的模板由「空间 → 模板」文件夹包含。
 *
 * @author AaronZZH & Kiro
 */

import type { SdocDocSummary } from "./fixtures"

const DEFINED_AT = "2026-12-14T00:00:00Z"

/** 模板库的分类，按此顺序显示 */
export const TEMPLATE_CATEGORIES = [
  { key: "project", label: "项目管理" },
  { key: "office", label: "办公" },
  { key: "presentation", label: "演示" },
  { key: "teaching", label: "教学" },
  { key: "data", label: "数据" },
  { key: "thinking", label: "思维" }
] as const

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]["key"]

export const TEMPLATE_UIDS = {
  onePageProject: "0193f000-0000-7000-8000-0000000e0001",
  okr: "0193f000-0000-7000-8000-0000000e0002",
  meeting: "0193f000-0000-7000-8000-0000000e0003",
  yearReview: "0193f000-0000-7000-8000-0000000e0004",
  course: "0193f000-0000-7000-8000-0000000e0005",
  table: "0193f000-0000-7000-8000-0000000e0006",
  mindMap: "0193f000-0000-7000-8000-0000000e0007"
} as const

const RICH_TEXT_VIEWS = ["rich-text", "text", "source"]

type Blocks = { kind: string; id: string; text?: string; title?: string }[]

/** 文档模板：套用后新建一份普通文档，以富文本视图打开 */
function docTemplate(options: {
  uid: string
  shortCode: string
  title: string
  icon: string
  category: TemplateCategory
  summary: string
  blocks: Blocks
}): SdocDocSummary {
  return {
    uid: options.uid,
    shortCode: options.shortCode,
    title: options.title,
    kind: "template",
    typeName: "文档模板",
    icon: options.icon,
    summary: options.summary,
    tags: [],
    updatedAt: DEFINED_AT,
    views: RICH_TEXT_VIEWS,
    defaultView: "rich-text",
    content: { blocks: options.blocks },
    meta: {
      purpose: options.summary,
      category: options.category,
      creates: {
        title: options.title,
        kind: "document",
        icon: options.icon,
        views: RICH_TEXT_VIEWS,
        defaultView: "rich-text"
      }
    }
  }
}

/** 即将推出的模板：只有说明，不能套用 */
function comingSoonTemplate(options: {
  uid: string
  shortCode: string
  title: string
  icon: string
  category: TemplateCategory
  summary: string
}): SdocDocSummary {
  return {
    uid: options.uid,
    shortCode: options.shortCode,
    title: options.title,
    kind: "template",
    typeName: "文档模板",
    icon: options.icon,
    summary: options.summary,
    tags: [],
    updatedAt: DEFINED_AT,
    views: RICH_TEXT_VIEWS,
    defaultView: "rich-text",
    content: {
      blocks: [{ kind: "text", id: "intro", text: `**即将推出**\n\n${options.summary}` }]
    },
    meta: { purpose: options.summary, category: options.category, comingSoon: true }
  }
}

const text = (id: string, value: string) => ({ kind: "text", id, text: value })
const page = (id: string, title: string) => ({ kind: "page", id, title })

export const ONE_PAGE_PROJECT_TEMPLATE = docTemplate({
  uid: TEMPLATE_UIDS.onePageProject,
  shortCode: "tpl-one-page-project",
  title: "一页纸项目管理",
  icon: "clipboard-list",
  category: "project",
  summary: "一页看全项目：目标、任务与负责人、里程碑、风险与本周进展",
  blocks: [
    text("info", "| 项目名称 | 负责人 | 开始 | 结束 |\n|---|---|---|---|\n| 　 | 　 | 　 | 　 |"),
    text("goal", "### 项目目标\n\n- 目标一：\n- 目标二：\n- 成功标准："),
    text(
      "tasks",
      "### 主要任务\n\n| 任务 | 负责人 | 开始 | 结束 | 状态 |\n|---|---|---|---|---|\n| 　 | 　 | 　 | 　 | 未开始 |\n| 　 | 　 | 　 | 　 | 进行中 |\n| 　 | 　 | 　 | 　 | 已完成 |"
    ),
    text(
      "milestones",
      "### 里程碑\n\n| 里程碑 | 计划日期 | 实际日期 |\n|---|---|---|\n| 启动 | 　 | 　 |\n| 交付 | 　 | 　 |"
    ),
    text(
      "risks",
      "### 风险与对策\n\n| 风险 | 影响 | 对策 | 负责人 |\n|---|---|---|---|\n| 　 | 高 / 中 / 低 | 　 | 　 |"
    ),
    text("progress", "### 本周进展\n\n- 已完成：\n- 下周计划：\n- 需要支持：")
  ]
})

export const OKR_TEMPLATE = docTemplate({
  uid: TEMPLATE_UIDS.okr,
  shortCode: "tpl-okr",
  title: "OKR",
  icon: "target",
  category: "project",
  summary: "按周期写目标与关键结果，记录信心指数与进度，周期末复盘",
  blocks: [
    text("cycle", "**周期**：　年第　季度　　**负责人**："),
    text(
      "o1",
      "### O1：\n\n| 关键结果 | 信心指数 | 进度 | 负责人 |\n|---|---|---|---|\n| KR1： | 5 / 10 | 0% | 　 |\n| KR2： | 5 / 10 | 0% | 　 |\n| KR3： | 5 / 10 | 0% | 　 |"
    ),
    text(
      "o2",
      "### O2：\n\n| 关键结果 | 信心指数 | 进度 | 负责人 |\n|---|---|---|---|\n| KR1： | 5 / 10 | 0% | 　 |\n| KR2： | 5 / 10 | 0% | 　 |"
    ),
    page("review", "周期复盘"),
    text("review-body", "### 复盘\n\n- 做得好的：\n- 没达成的与原因：\n- 下个周期调整：")
  ]
})

export const MEETING_TEMPLATE = docTemplate({
  uid: TEMPLATE_UIDS.meeting,
  shortCode: "tpl-meeting",
  title: "会议记录",
  icon: "calendar-check",
  category: "office",
  summary: "会议的时间、参会人、议题、讨论要点、决议与待办",
  blocks: [
    text(
      "info",
      "| 时间 | 地点 | 主持人 | 记录人 |\n|---|---|---|---|\n| 　 | 　 | 　 | 　 |\n\n**参会人**："
    ),
    text("agenda", "### 议题\n\n1. \n2. \n3. "),
    text("notes", "### 讨论要点\n\n- "),
    text("decisions", "### 决议\n\n- "),
    text(
      "todos",
      "### 待办\n\n| 事项 | 负责人 | 截止 | 完成 |\n|---|---|---|---|\n| 　 | 　 | 　 | ☐ |\n| 　 | 　 | 　 | ☐ |"
    )
  ]
})

export const YEAR_REVIEW_TEMPLATE = docTemplate({
  uid: TEMPLATE_UIDS.yearReview,
  shortCode: "tpl-year-review",
  title: "年终总结",
  icon: "trophy",
  category: "office",
  summary: "回顾一年：主要成果、关键数据、不足与反思、明年计划",
  blocks: [
    text("overview", "### 年度概览\n\n一句话总结今年："),
    text("results", "### 主要成果\n\n1. \n2. \n3. "),
    text(
      "metrics",
      "### 关键数据\n\n| 指标 | 年初目标 | 实际 | 完成率 |\n|---|---|---|---|\n| 　 | 　 | 　 | 　 |"
    ),
    page("reflection", "反思与计划"),
    text("lessons", "### 不足与反思\n\n- "),
    text("plan", "### 明年计划\n\n| 目标 | 关键举措 | 时间 |\n|---|---|---|\n| 　 | 　 | 　 |")
  ]
})

export const COMING_SOON_TEMPLATES: SdocDocSummary[] = [
  comingSoonTemplate({
    uid: TEMPLATE_UIDS.course,
    shortCode: "tpl-course",
    title: "课程",
    icon: "graduation-cap",
    category: "teaching",
    summary: "把多份演示组织为章节，跟踪学习进度"
  }),
  comingSoonTemplate({
    uid: TEMPLATE_UIDS.table,
    shortCode: "tpl-table",
    title: "表格",
    icon: "table",
    category: "data",
    summary: "行列数据，可排序、筛选与汇总"
  }),
  comingSoonTemplate({
    uid: TEMPLATE_UIDS.mindMap,
    shortCode: "tpl-mind-map",
    title: "思维导图",
    icon: "brain",
    category: "thinking",
    summary: "从一个中心主题展开分支，整理思路"
  })
]

/** 本文件定义的模板（演示模板另见 data/presentation.ts） */
export const SDOC_TEMPLATE_DOCS: SdocDocSummary[] = [
  ONE_PAGE_PROJECT_TEMPLATE,
  OKR_TEMPLATE,
  MEETING_TEMPLATE,
  YEAR_REVIEW_TEMPLATE,
  ...COMING_SOON_TEMPLATES
]
