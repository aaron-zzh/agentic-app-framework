/**
 * 智能文档本地数据：后端（AAF-134）就绪前供数字座舱使用，后续由 GraphQL 查询替换。
 *
 * @author AaronZZH & Kiro
 */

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

/** 文档摘要：列表与画板头部使用 */
export interface SdocDocSummary {
  uid: string
  shortCode: string
  title: string
  kind: SdocKind
  /** 业务类型名称，如「课程」「日记」 */
  typeName?: string
  summary: string
  tags: string[]
  spaceUid?: string
  favorite?: boolean
  inInbox?: boolean
  trashed?: boolean
  updatedAt: string
  /** 可用视图种类 */
  views: string[]
}

/** 应用：主要用于挂载的智能模板 */
export interface SdocApp {
  key: string
  name: string
  description: string
  /** lucide 图标名，由界面映射 */
  icon: string
  /** 站内跳转地址；为空表示即将上线 */
  href?: string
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

export const SDOC_SPACES: SdocDocSummary[] = [
  {
    uid: "0193f000-0000-7000-8000-000000000101",
    shortCode: "spMain01",
    title: "我的空间",
    kind: "space",
    summary: "个人知识与创作的默认空间",
    tags: [],
    updatedAt: "2026-12-12T10:00:00Z",
    views: ["outline", "space3d"]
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
    views: ["space3d", "outline"]
  }
]

export const SDOC_DOCS: SdocDocSummary[] = [
  {
    uid: WELCOME_DOC_UID,
    shortCode: "wElc0me1",
    title: "欢迎来到数字座舱",
    kind: "document",
    summary: "演练示例、最近空间与文档、待办与助理入口",
    tags: ["入门"],
    spaceUid: "0193f000-0000-7000-8000-000000000101",
    favorite: true,
    updatedAt: "2026-12-13T00:00:00Z",
    views: ["paged", "outline"]
  },
  {
    uid: "0193f000-0000-7000-8000-000000000002",
    shortCode: "eng4Strk",
    title: "四冲程发动机",
    kind: "document",
    typeName: "课程",
    summary: "进气、压缩、做功、排气四个冲程的讲解课件",
    tags: ["物理", "课件"],
    spaceUid: "0193f000-0000-7000-8000-000000000101",
    updatedAt: "2026-12-12T16:20:00Z",
    views: ["paged", "outline", "sequence"]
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
    views: ["concept-map", "outline"]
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
    views: ["paged", "outline"]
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
    views: ["outline"]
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
    views: ["paged"]
  }
]

export const SDOC_APPS: SdocApp[] = [
  {
    key: "dashboard",
    name: "仪表盘",
    description: "统计数据与助理实时状态",
    icon: "layout-dashboard",
    href: "/sdoc/dashboard"
  },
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
    description: "导入课件，逐页讲解、配音与数字人",
    icon: "graduation-cap"
  },
  {
    key: "presentation",
    name: "演示动画",
    description: "分页动画演示与视频生成",
    icon: "presentation"
  },
  {
    key: "video-edit",
    name: "视频剪辑",
    description: "图片、视频与配音的多轨剪辑",
    icon: "clapperboard"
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
  }
]
