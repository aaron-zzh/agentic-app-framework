/**
 * 「开发中」文档（本地数据）：尚未实现的入口（如在线演示的空白新建、从模板新建）点击后在画板打开它，
 * 以「开发中」视图呈现即将上线页（app/(dev)/coming-soon）。
 *
 * @author AaronZZH & Kiro
 */

import type { SdocDocSummary } from "./fixtures"

export const COMING_SOON_DOC_UID = "0193f000-0000-7000-8000-0000000f0001"

export const COMING_SOON_DOC: SdocDocSummary = {
  uid: COMING_SOON_DOC_UID,
  shortCode: "coming-soon",
  title: "开发中",
  kind: "document",
  icon: "sparkles",
  summary: "这项功能正在开发中，敬请期待",
  tags: [],
  updatedAt: "2026-12-14T00:00:00Z",
  views: ["coming-soon", "text"],
  defaultView: "coming-soon"
}
