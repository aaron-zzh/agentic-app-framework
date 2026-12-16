/**
 * 导航区数据文档（本地数据）：数字座舱应用文档的子文档，类型「导航」，完整文档。
 * 内容形状由类型文档「导航」定义（zod 源头见 runtime/content-schemas.ts 的 navDocContentSchema）；
 * 导航模块经应用结构注入的 props.source 引用本文档。组织规则见 docs/design/sdoc/cockpit.md「文档组织规则」。
 *
 * @author AaronZZH & Kiro
 */

import type { NavDocContent } from "../runtime/content-schemas"
import {
  appDocUid,
  DASHBOARD_DOC_UID,
  SDOC_DIR_UIDS,
  SDOC_FOLDER_UIDS,
  type SdocDocSummary
} from "./fixtures"

export const COCKPIT_NAV_UID = "0193f000-0000-7000-8000-00000000c002"

/** 每个导航项引用一份文档（目录、仪表盘、应用……），联系人为命令 */
const content: NavDocContent = {
  title: "数字座舱",
  groups: [
    {
      key: "quick",
      style: "icon",
      items: [
        { key: "recent", ref: SDOC_DIR_UIDS.recent },
        { key: "favorites", ref: SDOC_DIR_UIDS.favorites },
        { key: "tags", ref: SDOC_DIR_UIDS.tags }
      ]
    },
    {
      key: "main",
      style: "section",
      items: [
        { key: "spaces", ref: SDOC_FOLDER_UIDS.space },
        { key: "dashboard", ref: DASHBOARD_DOC_UID },
        { key: "projects", ref: appDocUid("projects") },
        { key: "me", ref: appDocUid("my-stats") },
        { key: "apps", ref: SDOC_DIR_UIDS.apps }
      ]
    },
    {
      key: "secondary",
      style: "section",
      items: [
        { key: "presentation", ref: appDocUid("presentation") },
        { key: "video-edit", ref: appDocUid("video-edit") },
        { key: "file-manager", ref: appDocUid("file-manager") },
        { key: "knowledge-map", ref: appDocUid("knowledge-map") },
        { key: "fifth-world", ref: appDocUid("fifth-world") },
        { key: "inbox", ref: SDOC_DIR_UIDS.inbox },
        { key: "contacts", command: "shell.contacts", label: "联系人", icon: "users" }
      ]
    },
    {
      key: "bottom",
      style: "footer",
      items: [
        { key: "trash", ref: SDOC_DIR_UIDS.trash },
        { key: "settings", ref: SDOC_DIR_UIDS.system }
      ]
    }
  ]
}

export const COCKPIT_NAV_DOC: SdocDocSummary = {
  uid: COCKPIT_NAV_UID,
  shortCode: "nav",
  title: "导航区",
  kind: "document",
  typeName: "导航",
  icon: "network",
  summary: "数字座舱的子文档：导航区的分组与导航项，每项引用一份文档或一条命令",
  tags: [],
  updatedAt: "2026-12-14T00:00:00Z",
  views: ["nav-preview", "text", "source"],
  defaultView: "nav-preview",
  content
}
