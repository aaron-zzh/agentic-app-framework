/**
 * 工作区数据文档（本地数据）：数字座舱应用文档的子文档，类型「工作区」，完整文档。
 * 工作区本身也是文档：注册的视图决定画板如何排列——bento（自由排列：拖动换位置、拖右下角调宽高）为默认，
 * panels（分栏：按布局预设，拖分隔条调大小）可切换。内容只放欢迎文档；每个画板打开哪份文档、顺序与大小
 * 是外壳界面状态（workspace-store），不写进文档。工作区模块经应用结构注入的 props.source 引用本文档。
 * 内容形状由类型文档「工作区」定义（zod 源头见 runtime/content-schemas.ts 的 workspaceContentSchema）。
 *
 * @author AaronZZH & Kiro
 */

import type { WorkspaceContent } from "../runtime/content-schemas"
import { type SdocDocSummary, WELCOME_DOC_UID } from "./fixtures"

export const WORKSPACE_DOC_UID = "0193f000-0000-7000-8000-00000000c003"

const content: WorkspaceContent = { welcomeDocUid: WELCOME_DOC_UID }

export const WORKSPACE_DOC: SdocDocSummary = {
  uid: WORKSPACE_DOC_UID,
  shortCode: "workspace",
  title: "工作区",
  kind: "document",
  typeName: "工作区",
  icon: "layout-dashboard",
  summary: "数字座舱的子文档：主区域的画板（最多 5 个），以自由排列或分栏视图呈现",
  tags: [],
  updatedAt: "2026-12-14T00:00:00Z",
  views: ["bento", "panels", "text", "source"],
  defaultView: "bento",
  content
}
