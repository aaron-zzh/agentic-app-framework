/**
 * 文档解析与资源解析接口：外壳向各模块提供，模块不直接读数据源。
 * 当前为本地实现（读 fixtures），GraphQL 就绪后只替换实现。
 *
 * @author AaronZZH & Kiro
 */

import {
  SDOC_APPS,
  SDOC_DOCS,
  SDOC_SAMPLE_LEARNING,
  SDOC_SPACES,
  type SdocApp,
  type SdocDocSummary,
  type SdocMyStats
} from "../data/fixtures"
import { COCKPIT_STRUCTURE, SDOC_MODULE_DEFS } from "../data/structure"
import { sdocMedia } from "../media"
import type { AppStructureDoc, ModuleDefDoc } from "./structure"

/** 导航中列出文档的分区 */
export type SdocListSection = "spaces" | "recent" | "tags" | "favorites" | "inbox" | "trash"

/** 按 uid 或短码取文档；内置模板、模块定义与应用也经此解析 */
export interface DocResolver {
  getDoc(uid: string): Promise<SdocDocSummary | null>
  listDocs(section: SdocListSection): Promise<SdocDocSummary[]>
  getStructure(uid: string): Promise<AppStructureDoc | null>
  getModuleDef(key: string): Promise<ModuleDefDoc | null>
  listApps(keys?: string[]): Promise<SdocApp[]>
  /** 未删除文档用到的标签及使用次数，按次数降序 */
  listTags(): Promise<{ name: string; count: number }[]>
  /** 当前用户的个人统计（「我的」应用） */
  getMyStats(): Promise<SdocMyStats>
}

/** 素材地址解析：CDN、签名地址等 */
export interface AssetResolver {
  resolve(path: string): string
}

function selectDocs(section: SdocListSection): SdocDocSummary[] {
  const alive = SDOC_DOCS.filter((doc) => !doc.trashed)
  switch (section) {
    case "spaces":
      return SDOC_SPACES
    case "recent":
      return [...alive].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    case "tags":
      return alive.filter((doc) => doc.tags.length > 0)
    case "favorites":
      return alive.filter((doc) => doc.favorite)
    case "inbox":
      return alive.filter((doc) => doc.inInbox)
    case "trash":
      return SDOC_DOCS.filter((doc) => doc.trashed)
  }
}

function countBy(values: string[]): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
}

export const localDocResolver: DocResolver = {
  async getDoc(uid) {
    return [...SDOC_DOCS, ...SDOC_SPACES].find((doc) => doc.uid === uid) ?? null
  },
  async listDocs(section) {
    return selectDocs(section)
  },
  async getStructure(uid) {
    return uid === COCKPIT_STRUCTURE.uid ? COCKPIT_STRUCTURE : null
  },
  async getModuleDef(key) {
    return SDOC_MODULE_DEFS.find((def) => def.key === key) ?? null
  },
  async listApps(keys) {
    if (!keys) return SDOC_APPS
    return keys.flatMap((key) => SDOC_APPS.filter((app) => app.key === key))
  },
  async listTags() {
    return countBy(SDOC_DOCS.filter((doc) => !doc.trashed).flatMap((doc) => doc.tags))
  },
  async getMyStats() {
    const alive = SDOC_DOCS.filter((doc) => !doc.trashed)
    return {
      docCount: alive.length,
      spaceCount: SDOC_SPACES.length,
      knowledgeCount: alive.filter((doc) => doc.kind === "knowledge").length,
      favoriteCount: alive.filter((doc) => doc.favorite).length,
      inboxCount: alive.filter((doc) => doc.inInbox).length,
      byType: countBy(alive.map((doc) => doc.typeName ?? "文档")),
      topTags: countBy(alive.flatMap((doc) => doc.tags)),
      recent: selectDocs("recent").slice(0, 5),
      learning: SDOC_SAMPLE_LEARNING
    }
  }
}

export const localAssetResolver: AssetResolver = {
  resolve: sdocMedia
}
