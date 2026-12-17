/**
 * 内置业务类型的短码与类型判断：代码按类型短码与后端返回的继承链（type.lineage）判断类型，不按类型名。
 *
 * @example
 * if (isOfType(doc, SDOC_TYPE_CODES.presentation)) openPresenter(doc)
 *
 * @author AaronZZH & Kiro
 */

import type { SdocDocSummary } from "../data/fixtures"

/** 内置类型文档的短码（后端类型文档 shortCode） */
export const SDOC_TYPE_CODES = {
  /** 应用结构 */
  structure: "t-struct",
  /** 导航 */
  nav: "t-nav",
  /** 目录 */
  directory: "t-dir",
  /** 文件夹 */
  folder: "t-folder",
  /** 仪表盘 */
  dashboard: "t-dash",
  /** 工作区 */
  workspace: "t-workspace",
  /** 引导 */
  guide: "t-guide",
  /** 演示 */
  presentation: "t-presentation",
  /** 演示模板 */
  presentationTemplate: "t-presentation-template",
  /** 插件 */
  plugin: "t-plugin",
  /** 视图 */
  view: "t-view",
  /** 文档模板 */
  docTemplate: "t-doc-template",
  /** 组件 */
  widget: "t-widget",
  /** 模块 */
  module: "t-module",
  /** 应用 */
  app: "t-app",
  /** 类型 */
  type: "t-type",
  /** 文档 */
  doc: "t-doc"
} as const

export type SdocTypeCode = (typeof SDOC_TYPE_CODES)[keyof typeof SDOC_TYPE_CODES]

/** 文档是否属于该类型（含子类型）：看类型继承链是否包含该短码；没有类型信息时为 false */
export function isOfType(doc: Pick<SdocDocSummary, "type"> | null | undefined, code: string) {
  return doc?.type?.lineage.includes(code) ?? false
}
