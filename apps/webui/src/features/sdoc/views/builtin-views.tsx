/**
 * 数字座舱内置的视图种类：有渲染器的为纯文本、源码、富文本、翻转卡片、卡片堆、目录列表、导航预览、组件（编排视图）；
 * 翻转卡片与卡片堆同时提供列表渲染器，标了 view: card-flip 或 card-stack 的列表块用它们呈现；
 * 分页、大纲、串联、概念图、三维、卡片只登记名称，渲染引擎（DocSurface）接入后提供实现。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ScrollArea } from "@/components/ui/scroll-area"
import { DirectoryView } from "../directory/DirectoryView"
import { isDirectoryContent, isWidgetNode } from "../runtime/structure"
import { createViewRegistry, type ViewRenderProps } from "../runtime/view-registry"
import { WidgetTree } from "../runtime/WidgetTree"
import { CardFlipList } from "../sense-ui/widgets/card-flip"
import { CardStackList } from "../sense-ui/widgets/card-stack"
import { SourceEditor } from "../source/SourceEditor"
import { createListItemsView } from "./ListItemsView"
import { NavPreview } from "./NavPreview"
import { RichTextView } from "./RichTextView"
import { TextView } from "./TextView"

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
  { key: "paged", icon: "book-open", label: "分页", kind: "arranged", description: "分页演示" },
  {
    key: "outline",
    icon: "list-tree",
    label: "大纲",
    kind: "auto",
    description: "按包含关系展开内容"
  },
  {
    key: "sequence",
    icon: "list-ordered",
    label: "串联",
    kind: "auto",
    description: "按先后关系串联内容"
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
