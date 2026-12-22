/**
 * 数字座舱内置的视图种类：有渲染器的为纯文本、源码、富文本、翻转卡片、卡片堆、目录列表、导航预览、组件（编排视图），
 * 以及在线演示的分页与大纲（AAF-141，视图定义见 data/presentation.ts；DocSurface 接入后替换为通用实现）、模板库（AAF-142）、
 * 通用视频视图（AAF-148，演示与文档的类型级视图）；
 * 翻转卡片与卡片堆同时提供列表渲染器，标了 view: card-flip 或 card-stack 的列表块用它们呈现；
 * 串联、概念图、三维、卡片只登记名称，渲染引擎（DocSurface）接入后提供实现。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import dynamic from "next/dynamic"
import { ScrollArea } from "@/components/ui/scroll-area"
import { DirectoryView } from "../directory/DirectoryView"
import { FileManagerView } from "../files/FileManagerView"
import { FileStatsView } from "../files/FileStatsView"
import { isDirectoryContent, isWidgetNode } from "../runtime/structure"
import { createViewRegistry, type ViewRenderProps } from "../runtime/view-registry"
import { WidgetTree } from "../runtime/WidgetTree"
import { CardFlipList } from "../sense-ui/widgets/card-flip"
import { CardStackList } from "../sense-ui/widgets/card-stack"
import { SourceEditor } from "../source/SourceEditor"
import { ComingSoonView } from "./ComingSoonView"
import { createListItemsView } from "./ListItemsView"
import { NavPreview } from "./NavPreview"
import { PresentationHomeView } from "./PresentationHomeView"
import { PresentationOutlineView } from "./PresentationOutlineView"
import { RichTextView } from "./RichTextView"
import { TemplateGalleryView } from "./TemplateGalleryView"
import { TextView } from "./TextView"
import { VideoEditHomeView } from "./VideoEditHomeView"
import { VideoView } from "./VideoView"

/** 分页播放器依赖 react-pdf（需要浏览器），只在客户端加载 */
const PresentationView = dynamic(() => import("./PresentationView"), { ssr: false })

function SourceView({ doc }: ViewRenderProps) {
  return <SourceEditor doc={doc} />
}

function ListView({ doc }: ViewRenderProps) {
  if (!isDirectoryContent(doc.content)) {
    return <p className="p-4 text-muted-foreground text-sm">列表视图只用于目录文档</p>
  }
  return (
    <ScrollArea className="h-full">
      <DirectoryView content={doc.content} />
    </ScrollArea>
  )
}

/** 组件视图（编排视图）：布局是组件树，内容层作为 /content 绑定的数据 */
function WidgetsView({ doc, layout }: ViewRenderProps) {
  if (!isWidgetNode(layout)) {
    return <p className="p-4 text-muted-foreground text-sm">此文档的组件视图还没有布局</p>
  }
  return <WidgetTree node={layout} content={doc.content} />
}

export const builtinViews = createViewRegistry([
  {
    key: "text",
    icon: "file-text",
    label: "纯文本",
    kind: "auto",
    description: "以纯文本查看任何文档：元数据、包含的子文档、内容层与视图层",
    component: TextView
  },
  {
    key: "rich-text",
    icon: "pilcrow",
    label: "富文本",
    kind: "auto",
    description: "把内容中的块排成一篇富文本，遇到 page 块分页；列表块按其标记的视图种类呈现",
    component: RichTextView
  },
  {
    key: "card-flip",
    icon: "flip-horizontal",
    label: "翻转卡片",
    kind: "auto",
    description: "以翻转卡片展示文档中列表的条目；也是列表块的一种呈现方式",
    component: createListItemsView(CardFlipList),
    listRenderer: CardFlipList
  },
  {
    key: "card-stack",
    icon: "layers",
    label: "卡片堆",
    kind: "auto",
    description: "以一叠卡片逐张展示文档中列表的条目；也是列表块的一种呈现方式",
    component: createListItemsView(CardStackList),
    listRenderer: CardStackList
  },
  {
    key: "source",
    icon: "code",
    label: "源码",
    kind: "auto",
    description: "以 JSON 查看与修改文档源码",
    component: SourceView
  },
  {
    key: "list",
    icon: "list",
    label: "列表",
    kind: "auto",
    description: "按目录的查询列出文档",
    component: ListView
  },
  {
    key: "nav-preview",
    icon: "network",
    label: "预览",
    kind: "auto",
    description: "按分组列出导航项及其引用",
    component: NavPreview
  },
  {
    key: "widgets",
    icon: "layout-dashboard",
    label: "组件",
    kind: "arranged",
    description: "按视图层的组件树组装语义组件",
    component: WidgetsView
  },
  {
    key: "paged",
    icon: "book-open",
    label: "分页",
    kind: "arranged",
    description: "分页演示：按时间播放页背景、内容块、转场、字幕与数字人（视图定义 v-paged）",
    component: PresentationView
  },
  {
    key: "outline",
    icon: "list-tree",
    label: "大纲",
    kind: "auto",
    description: "按内容单元树列出章节与页；演示中显示每页讲稿状态（视图定义 v-outline）",
    component: PresentationOutlineView
  },
  {
    key: "video",
    icon: "square-play",
    label: "视频",
    kind: "auto",
    description:
      "播放文档里的视频与导出成片，播完接下一个，本文档播完切到系列中的下一份；舞台手势切视频，底部视频列表（视图定义 v-video）",
    component: VideoView
  },
  {
    key: "template-gallery",
    icon: "layout-template",
    label: "模板库",
    kind: "auto",
    description: "把文件夹包含的模板按分类排成模板库，点「使用」套用模板新建文档",
    component: TemplateGalleryView
  },
  {
    key: "presentation-home",
    icon: "presentation",
    label: "首页",
    kind: "auto",
    description: "在线演示的首页：导入 PDF 等新建入口与我的演示",
    component: PresentationHomeView
  },
  {
    key: "video-edit-home",
    icon: "clapperboard",
    label: "首页",
    kind: "auto",
    description: "视频剪辑的首页：新建入口与我的剪辑",
    component: VideoEditHomeView
  },
  {
    key: "file-manager",
    icon: "folder-open",
    label: "文件",
    kind: "auto",
    description: "文件管理：上传、筛选、预览、下载与删除平台文件（附件）",
    component: FileManagerView
  },
  {
    key: "file-stats",
    icon: "chart-column",
    label: "统计",
    kind: "auto",
    description: "文件统计：数量与占用、上传趋势、按类型的存储分布、最近与最大文件",
    component: FileStatsView
  },
  {
    key: "coming-soon",
    icon: "sparkles",
    label: "开发中",
    kind: "auto",
    description: "尚未实现的功能：显示即将上线页",
    component: ComingSoonView
  },
  {
    key: "sequence",
    icon: "list-ordered",
    label: "串联",
    kind: "auto",
    description: "按包含顺序首尾相接各子文档连续播放"
  },
  {
    key: "concept-map",
    icon: "waypoints",
    label: "概念图",
    kind: "auto",
    description: "知识点与关系"
  },
  { key: "space3d", icon: "box", label: "三维", kind: "arranged", description: "空间中的放置" },
  { key: "card", icon: "layout-grid", label: "卡片", kind: "auto", description: "以卡片概览文档" },
  // 工作区文档的视图：由工作区模块在主区域呈现（Workspace），画板中只显示占位
  {
    key: "bento",
    icon: "layout-dashboard",
    label: "自由排列",
    kind: "auto",
    description: "工作区的画板排在便当网格里，拖动换位置、拖右下角调宽高"
  },
  {
    key: "panels",
    icon: "columns-2",
    label: "分栏",
    kind: "auto",
    description: "工作区的画板按布局预设分栏，拖分隔条调大小"
  }
])
