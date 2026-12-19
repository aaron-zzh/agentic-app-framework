/**
 * 智能文档本地数据：后端（AAF-134）就绪前供数字座舱使用，后续由 GraphQL 查询替换。
 *
 * @author AaronZZH & Kiro
 */

import { PRESENTATION_APP_DETAILS } from "./presentation"

/** 应用文档在应用键之外的组成（适用类型、视图、模板、插件、工具）；没有的应用只记应用键 */
const APP_DETAILS: Record<string, Record<string, unknown>> = {
  presentation: PRESENTATION_APP_DETAILS
}

/** 文档种类，见领域模型「文档种类」 */
export type SdocKind =
  | "document"
  | "template"
  | "space"
  | "knowledge"
  | "annotation"
  | "widget"
  | "plugin"
  | "type"

/**
 * 业务类型：取自类型文档的内容层，沿 extends 合并继承（同后端 GraphQL SdocType）。
 * 代码中按 shortCode / lineage 判断类型，不按类型名。
 */
export interface SdocDocType {
  uid: string
  /** 类型文档短码，如 t-presentation */
  shortCode: string
  title: string
  /** 类型名（显示用） */
  typeName: string
  baseKind: string
  /** 从自身到根的类型短码 */
  lineage: string[]
  views: string[]
  /** 内容层 JSON Schema，未声明时为 null；读文档摘要时不取（undefined） */
  contentSchema?: unknown
  /** 视图层 JSON Schema，未声明时为 null；读文档摘要时不取（undefined） */
  layoutsSchema?: unknown
  /** 字段定义；读文档摘要时不取（undefined） */
  fields?: unknown[]
}

/** 文档摘要：列表与画板头部使用 */
export interface SdocDocSummary {
  uid: string
  shortCode: string
  title: string
  kind: SdocKind
  /** 业务类型名称，如「演示」「日记」；仅用于显示，判断类型用 type.lineage（见 runtime/doc-types） */
  typeName?: string
  /** 业务类型（后端 SdocType）：判断类型、取内容层 schema 等；本地数据没有 */
  type?: SdocDocType
  summary: string
  tags: string[]
  /** 内置文档（随部署发布，用户不可改）；定缓存保鲜时间用，本地数据没有 */
  builtin?: boolean
  spaceUid?: string
  favorite?: boolean
  inInbox?: boolean
  /** 本人是否为所有者（后端判定）：可修改、移入垃圾箱、在其中导入追加；本地数据没有 */
  owned?: boolean
  trashed?: boolean
  updatedAt: string
  /** 当前版本号：保存新版本时作基线（baseVersionNo）；前端新建、尚未保存的文档没有 */
  versionNo?: number
  /**
   * 文档注册的视图种类，画板右上角的视图切换只列这些；纯文本（text）与源码（source）也要显式注册。
   * 视图种类须在视图种类注册表中登记，并在该文档类型允许的视图内（类型文档的 views）。
   * 只存在于快照中：读文档摘要（DocResolver.getDocSummary 等）时为空数组，需要视图的地方读完整文档。
   */
  views: string[]
  /** 默认视图：打开文档时先用它；不写或不在 views 内时用 views 的第一个 */
  defaultView?: string
  /** lucide 图标名，导航等处引用文档时使用 */
  icon?: string
  /**
   * 内容层（DSL 的 JSON 形态）：目录的查询、导航的分组、应用结构的插槽、仪表盘的数据等。
   * 组件树绑定它时用 { "@path": "/content/…" }。普通文档的内容单元待文档引擎接入，当前不填。
   */
  content?: unknown
  /**
   * 视图层：编排视图的布局数据，视图键 → 布局；widgets 视图的布局是组件树。
   * 只放结构（用哪个组件、怎么摆、绑定到哪），不放数据。
   */
  layouts?: Record<string, unknown>
  /**
   * 包含关系：有序的子文档 uid。子文档是独立的文档，有自己的版本（见领域模型「组合约束」），
   * 如数字座舱应用文档包含导航区数据文档。
   */
  contains?: string[]
  /** 元数据层中与模板相关的字段：模板的分类与套用结果，或由模板创建的文档的来源 */
  meta?: SdocDocMeta
  /**
   * 快照元数据原样，保存时以它为底：快照 doc 中除身份层、内容层、视图层与本人或存储状态以外的全部顶层键
   * （含前端未映射的键）。只读，改元数据改上面的映射字段；只有完整文档有，摘要、本地数据与新建草稿没有。
   */
  docMeta?: Record<string, unknown>
}

/** 套用模板后新建的文档：标题、种类、类型与视图 */
export interface SdocTemplateCreates {
  title: string
  kind: SdocKind
  /** 不写为普通文档 */
  typeName?: string
  icon?: string
  views: string[]
  defaultView?: string
}

/** 元数据层（当前只放模板相关的字段，见 docs/design/sdoc/document-engine.md「模板即文档」） */
export interface SdocDocMeta {
  /** 模板：适用场景 */
  purpose?: string
  /** 模板：模板库中的分类键（见 data/templates.ts 的 TEMPLATE_CATEGORIES） */
  category?: string
  /** 模板：封面图片地址，不写时用图标 */
  cover?: string
  /** 模板：套用后新建什么文档；不写则不能套用 */
  creates?: SdocTemplateCreates
  /** 模板：即将推出，模板库列出但不能使用 */
  comingSoon?: boolean
  /** 由模板创建的文档：来源模板的 uid（派生关系 derived_from） */
  template?: string
}

/**
 * 文档在源码视图中的文本：有视图层时为 { content, layouts }，否则只有内容层。
 */
export function docSource(doc: SdocDocSummary): unknown {
  return doc.layouts === undefined ? doc.content : { content: doc.content, layouts: doc.layouts }
}

/** 应用：主要用于挂载的智能模板；由应用文档（typeName 为「应用」）派生 */
export interface SdocApp {
  /** 应用文档的 uid，导航等处按它把文档引用对应到应用 */
  uid: string
  key: string
  name: string
  description: string
  /** lucide 图标名，由界面映射 */
  icon: string
  /** 站内跳转地址；为空表示即将上线 */
  href?: string
  /** 应用首页视图：应用文档的默认视图，如在线演示的 presentation-home；不写时用卡片视图 */
  homeView?: string
  /** 首页之外的应用视图，排在首页之后，如文件管理的统计 file-stats */
  extraViews?: string[]
}

/** 个人统计（「我的」应用）：文档与知识按本地数据计算，学习数据为示例 */
export interface SdocMyStats {
  docCount: number
  spaceCount: number
  knowledgeCount: number
  favoriteCount: number
  inboxCount: number
  byType: { name: string; count: number }[]
  topTags: { name: string; count: number }[]
  recent: SdocDocSummary[]
  learning: {
    /** 学习数据尚无来源，当前为示例 */
    sample: true
    weekMinutes: number
    streakDays: number
    reviewDue: number
    /** 复习完成率，0～1 */
    reviewDoneRate: number
    daily: { day: string; minutes: number }[]
  }
}

/** 学习统计示例：学习记录接入前使用 */
export const SDOC_SAMPLE_LEARNING: SdocMyStats["learning"] = {
  sample: true,
  weekMinutes: 320,
  streakDays: 6,
  reviewDue: 12,
  reviewDoneRate: 0.75,
  daily: [
    { day: "周一", minutes: 30 },
    { day: "周二", minutes: 45 },
    { day: "周三", minutes: 0 },
    { day: "周四", minutes: 60 },
    { day: "周五", minutes: 50 },
    { day: "周六", minutes: 75 },
    { day: "周日", minutes: 60 }
  ]
}

export const WELCOME_DOC_UID = "0193f000-0000-7000-8000-000000000001"
export const DASHBOARD_DOC_UID = "0193f000-0000-7000-8000-000000000007"

/**
 * 文件夹文档的 uid（文档见 folders.ts）：导航「空间」引用 space，空间包含组件、模块、类型、数据四个文件夹。
 * 放在这里是为了让 nav.ts 与 folders.ts 都能引用而不互相依赖。
 */
export const SDOC_FOLDER_UIDS = {
  space: "0193f000-0000-7000-8000-0000000c0001",
  widgets: "0193f000-0000-7000-8000-0000000c0002",
  data: "0193f000-0000-7000-8000-0000000c0003",
  modules: "0193f000-0000-7000-8000-0000000c0004",
  types: "0193f000-0000-7000-8000-0000000c0005",
  examples: "0193f000-0000-7000-8000-0000000c0006",
  templates: "0193f000-0000-7000-8000-0000000c0007"
} as const

/** 目录文档的 uid：导航项经它们引用各分区 */
export const SDOC_DIR_UIDS = {
  recent: "0193f000-0000-7000-8000-0000000b0001",
  favorites: "0193f000-0000-7000-8000-0000000b0002",
  tags: "0193f000-0000-7000-8000-0000000b0003",
  spaces: "0193f000-0000-7000-8000-0000000b0004",
  inbox: "0193f000-0000-7000-8000-0000000b0005",
  trash: "0193f000-0000-7000-8000-0000000b0006",
  apps: "0193f000-0000-7000-8000-0000000b0007",
  system: "0193f000-0000-7000-8000-0000000b0008"
} as const

function directory(
  section: keyof typeof SDOC_DIR_UIDS,
  title: string,
  icon: string,
  summary: string,
  note?: string
): SdocDocSummary {
  return {
    uid: SDOC_DIR_UIDS[section],
    shortCode: section === "system" ? "settings" : section,
    title,
    kind: "document",
    typeName: "目录",
    icon,
    summary,
    tags: [],
    updatedAt: "2026-12-14T00:00:00Z",
    views: ["list", "text", "source"],
    content: note ? { list: { section }, note } : { list: { section } }
  }
}

/** 目录文档：内容是一个查询，打开时在导航二级面板列出结果 */
export const SDOC_DIRECTORIES: SdocDocSummary[] = [
  directory("recent", "最近", "clock", "按更新时间排列的文档"),
  directory("favorites", "收藏", "star", "收藏的文档"),
  directory("tags", "标签", "tags", "按标签筛选文档"),
  directory("spaces", "空间列表", "globe", "所有空间"),
  directory("inbox", "收集箱", "inbox", "待整理的碎片"),
  directory("trash", "垃圾箱", "trash", "已删除的文档"),
  directory("apps", "应用", "layout-grid", "所有应用文档"),
  directory(
    "system",
    "设置",
    "settings",
    "数字座舱的定义文档",
    "数字座舱由这些文档定义。打开后切换到「源码」视图即可修改，保存后立即生效，可随时恢复默认。"
  )
]

export const SDOC_SPACES: SdocDocSummary[] = [
  {
    uid: "0193f000-0000-7000-8000-000000000101",
    shortCode: "spMain01",
    title: "我的空间",
    kind: "space",
    summary: "个人知识与创作的默认空间",
    tags: [],
    updatedAt: "2026-12-12T10:00:00Z",
    views: ["outline", "space3d", "text"]
  },
  {
    uid: "0193f000-0000-7000-8000-000000000102",
    shortCode: "spPalace",
    title: "记忆宫殿",
    kind: "space",
    typeName: "记忆宫殿",
    summary: "按位置记忆的知识点空间",
    tags: ["记忆"],
    updatedAt: "2026-12-11T08:30:00Z",
    views: ["space3d", "outline", "text"]
  }
]

export const SDOC_DOCS: SdocDocSummary[] = [
  {
    uid: WELCOME_DOC_UID,
    shortCode: "welcome",
    title: "欢迎来到数字座舱",
    kind: "document",
    summary: "演练示例、最近空间与文档、待办与助理入口",
    tags: ["入门"],
    spaceUid: "0193f000-0000-7000-8000-000000000101",
    favorite: true,
    updatedAt: "2026-12-13T00:00:00Z",
    views: ["paged", "outline", "text"]
  },
  {
    uid: "0193f000-0000-7000-8000-000000000002",
    shortCode: "eng4Strk",
    title: "四冲程发动机",
    kind: "document",
    typeName: "演示",
    summary: "进气、压缩、做功、排气四个冲程的讲解课件",
    tags: ["物理", "课件"],
    spaceUid: "0193f000-0000-7000-8000-000000000101",
    updatedAt: "2026-12-12T16:20:00Z",
    views: ["paged", "outline", "text"]
  },
  {
    uid: "0193f000-0000-7000-8000-000000000003",
    shortCode: "kmMath01",
    title: "高等数学知识地图",
    kind: "knowledge",
    typeName: "知识地图",
    summary: "极限、导数、积分与级数的知识点关系",
    tags: ["数学", "复习"],
    spaceUid: "0193f000-0000-7000-8000-000000000101",
    favorite: true,
    updatedAt: "2026-12-12T09:10:00Z",
    views: ["concept-map", "outline", "text"]
  },
  {
    uid: "0193f000-0000-7000-8000-000000000004",
    shortCode: "dry1212a",
    title: "12 月 12 日日记",
    kind: "document",
    typeName: "日记",
    summary: "雨天、咖啡馆、读书与一个关于 AI 伦理的想法",
    tags: ["日记"],
    updatedAt: "2026-12-12T22:40:00Z",
    views: ["paged", "outline", "text"]
  },
  {
    uid: "0193f000-0000-7000-8000-000000000005",
    shortCode: "inbVoice",
    title: "语音速记：明天记得交报告",
    kind: "document",
    typeName: "碎片",
    summary: "通勤路上的语音记录，待整理",
    tags: [],
    inInbox: true,
    updatedAt: "2026-12-13T07:50:00Z",
    views: ["outline", "text"]
  },
  {
    uid: DASHBOARD_DOC_UID,
    shortCode: "dashboard",
    title: "仪表盘",
    kind: "document",
    typeName: "仪表盘",
    icon: "layout-dashboard",
    summary: "统计数据与助理实时状态",
    tags: [],
    updatedAt: "2026-12-14T00:00:00Z",
    views: ["widgets", "text", "source"],
    defaultView: "widgets",
    // 内容层只放数据；结构（组件树）在视图层 layouts.widgets
    content: {
      subjects: [
        { value: "数学", label: "数学" },
        { value: "物理", label: "物理" },
        { value: "语文", label: "语文" }
      ]
    },
    // 组件树：容器 sense.hud 按 left、center、right 摆放子组件
    layouts: {
      widgets: {
        widget: "sense.hud",
        slots: {
          center: [{ widget: "aaf.assistant-canvas" }],
          left: [
            // 概况：基础组件绑定外部数据源 /source/myStats，引擎用 TanStack Query 读取
            {
              id: "overview",
              widget: "sense.card",
              props: { title: "概况" },
              children: [
                {
                  widget: "sense.value",
                  props: { label: "文档（份）", value: { "@path": "/source/myStats/docCount" } }
                },
                {
                  widget: "sense.value",
                  props: { label: "空间（个）", value: { "@path": "/source/myStats/spaceCount" } }
                },
                {
                  widget: "sense.value",
                  props: {
                    label: "知识点（个）",
                    value: { "@path": "/source/myStats/knowledgeCount" }
                  }
                },
                {
                  widget: "sense.value",
                  props: {
                    label: "收藏（份）",
                    value: { "@path": "/source/myStats/favoriteCount" }
                  }
                },
                {
                  widget: "sense.value",
                  props: { label: "待整理（条）", value: { "@path": "/source/myStats/inboxCount" } }
                }
              ]
            },
            { widget: "sdoc.learning-week" },
            // 由 DSL 定义的组件 sdoc.subject-picker：把本文档内容层的学科列表经 items 注入，
            // 组件内部用 /props/items 读取；选中项是组件自己的交互状态，外层看不到
            {
              id: "collab-demo",
              widget: "sdoc.subject-picker",
              props: {
                title: "协作演示",
                items: { "@path": "/content/subjects" }
              }
            }
          ],
          right: [
            { widget: "sdoc.assistant-status", props: { limit: 5 } },
            { widget: "aaf.agent-run-stats" }
          ]
        }
      }
    }
  },
  {
    uid: "0193f000-0000-7000-8000-000000000006",
    shortCode: "oldDraft",
    title: "旧的演示草稿",
    kind: "document",
    summary: "已删除的演示草稿",
    tags: [],
    trashed: true,
    updatedAt: "2026-12-01T12:00:00Z",
    views: ["paged", "text"]
  }
]

/** 应用清单：每项生成一份应用文档（见 SDOC_APP_DOCS），不单独作为数据源使用；uid 由 appDocUid 按位置生成 */
const SDOC_APPS: Omit<SdocApp, "uid">[] = [
  {
    key: "knowledge-map",
    name: "知识地图",
    description: "知识点与关系的可视化与学习路径",
    icon: "network"
  },
  { key: "knowledge-base", name: "知识库", description: "资料收集、整理与问答", icon: "library" },
  {
    key: "memory-palace",
    name: "记忆宫殿",
    description: "在三维空间中按位置记忆知识点",
    icon: "landmark"
  },
  { key: "study-room", name: "自习室", description: "与同学同步专注与学习进度", icon: "users" },
  {
    key: "course",
    name: "课程",
    description: "把多份演示组织为章节，跟踪学习进度（待开发）",
    icon: "graduation-cap"
  },
  {
    key: "presentation",
    name: "在线演示",
    description: "分页演示：导入课件、讲稿配音、数字人讲解与录制成视频",
    icon: "presentation",
    href: "/sdoc/presentation",
    homeView: "presentation-home"
  },
  {
    key: "video-edit",
    name: "视频剪辑",
    description: "图片、视频与配音的多轨剪辑",
    icon: "clapperboard",
    href: "/sdoc/video-edit",
    homeView: "video-edit-home"
  },
  {
    key: "smart-diary",
    name: "智能日记",
    description: "碎片收集、自动排版与成长报告",
    icon: "notebook-pen"
  },
  {
    key: "exam-review",
    name: "复习备考",
    description: "记忆卡、错题与复习计划",
    icon: "book-check"
  },
  {
    key: "fifth-world",
    name: "第五世界",
    description: "与助理一起探索中心城与五座子城，生成知识地图",
    icon: "orbit"
  },
  {
    key: "projects",
    name: "项目",
    description: "发布、领取与交付项目，获得积分",
    icon: "folder-kanban"
  },
  {
    key: "my-stats",
    name: "我的",
    description: "个人的文档、知识与学习统计",
    icon: "chart-column",
    href: "/sdoc/me"
  },
  {
    key: "creative-studio",
    name: "创作工作室",
    description: "AI 生图、视频、文案与项目创作",
    icon: "sparkles",
    href: "/studio"
  },
  // 应用文档 uid 按清单位置生成（appDocUid），新应用只能加在末尾
  {
    key: "file-manager",
    name: "文件管理",
    description: "上传、预览、下载与删除图片、视频、文档等附件",
    icon: "folder-open",
    href: "/sdoc/file-manager",
    homeView: "file-manager",
    extraViews: ["file-stats"]
  }
]

/** 应用文档的 uid，按应用键生成 */
export function appDocUid(key: string): string {
  const index = SDOC_APPS.findIndex((app) => app.key === key)
  return `0193f000-0000-7000-8000-0000000a${String(index + 1).padStart(4, "0")}`
}

/** 应用文档：主要用于挂载的智能模板，内容记录应用键与已上线应用的入口 */
export const SDOC_APP_DOCS: SdocDocSummary[] = SDOC_APPS.map((app) => ({
  uid: appDocUid(app.key),
  shortCode: app.key,
  title: app.name,
  kind: "template",
  typeName: "应用",
  icon: app.icon,
  summary: app.description,
  tags: [],
  updatedAt: "2026-12-14T00:00:00Z",
  views: app.homeView
    ? [app.homeView, ...(app.extraViews ?? []), "card", "text"]
    : ["card", "text"],
  defaultView: app.homeView,
  content: {
    app: app.href ? { key: app.key, href: app.href } : { key: app.key },
    // 应用的组成：适用类型、加入的视图、带的模板、启用的插件与工具（见 presentation.ts）
    ...APP_DETAILS[app.key]
  }
}))
