/**
 * 文档解析与资源解析接口：外壳向各模块提供，模块不直接读数据源。
 * 当前为本地实现（读 local-repo），GraphQL 就绪后只替换实现。
 *
 * @author AaronZZH & Kiro
 */

import {
  SDOC_SAMPLE_LEARNING,
  type SdocApp,
  type SdocDocSummary,
  type SdocMyStats
} from "../data/fixtures"
import { localRepo } from "../data/local-repo"
import { sdocMedia } from "../media"
import {
  type AppStructureDoc,
  isAppStructureContent,
  isModuleDefContent,
  isWidgetDefContent,
  type ModuleDefDoc,
  type SdocListSection,
  type WidgetDefContent
} from "./structure"

/** 按 uid 取文档；内置模板、模块定义、导航、目录与应用也经此解析 */
export interface DocResolver {
  getDoc(uid: string): Promise<SdocDocSummary | null>
  /** 按短码取文档：地址栏 /sdoc/{短码} 打开文档时用 */
  getDocByShortCode(code: string): Promise<SdocDocSummary | null>
  /** 包含该文档的父文档（包含关系反查） */
  listParents(uid: string): Promise<SdocDocSummary[]>
  listDocs(section: SdocListSection): Promise<SdocDocSummary[]>
  getStructure(uid: string): Promise<AppStructureDoc | null>
  getModuleDef(key: string): Promise<ModuleDefDoc | null>
  /** 全部组件定义（内容层），渲染组件树时按键查找由 DSL 定义的组件 */
  listWidgetDefs(): Promise<WidgetDefContent[]>
  /** 应用文档派生的应用清单；传 keys 时按其顺序返回 */
  listApps(keys?: string[]): Promise<SdocApp[]>
  /** 未删除文档用到的标签及使用次数，按次数降序 */
  listTags(): Promise<{ name: string; count: number }[]>
  /** 当前用户的个人统计（「我的」应用） */
  getMyStats(): Promise<SdocMyStats>
  /** 保存文档源码（内容层，有视图层时为 { content, layouts }，见 docSource）；形状不合法时 reject，带错误说明 */
  saveDocSource(uid: string, source: unknown): Promise<SdocDocSummary>
  /** 恢复文档的内置源码 */
  resetDocSource(uid: string): Promise<void>
  /** 文档源码是否被本地修改过 */
  isDocSourceModified(uid: string): Promise<boolean>
}

/** 素材地址解析：CDN、签名地址等 */
export interface AssetResolver {
  resolve(path: string): string
}

function selectDocs(section: SdocListSection): SdocDocSummary[] {
  const docs = localRepo.userDocs()
  const alive = docs.filter((doc) => !doc.trashed)
  switch (section) {
    case "spaces":
      return localRepo.spaces()
    case "recent":
      return [...alive].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    case "tags":
      return alive.filter((doc) => doc.tags.length > 0)
    case "favorites":
      return alive.filter((doc) => doc.favorite)
    case "inbox":
      return alive.filter((doc) => doc.inInbox)
    case "trash":
      return docs.filter((doc) => doc.trashed)
    case "apps":
      return localRepo.appDocs()
    case "system":
      return localRepo.systemDocs()
  }
}

function countBy(values: string[]): { name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
}

/** 应用文档 → 应用；内容不是应用形状时跳过 */
function toApp(doc: SdocDocSummary): SdocApp | null {
  const content = doc.content as { app?: { key?: unknown; href?: unknown } } | undefined
  const key = content?.app?.key
  if (typeof key !== "string") return null
  const href = content?.app?.href
  return {
    key,
    name: doc.title,
    description: doc.summary,
    icon: doc.icon ?? "square",
    href: typeof href === "string" ? href : undefined
  }
}

export const localDocResolver: DocResolver = {
  async getDoc(uid) {
    return localRepo.get(uid)
  },
  async getDocByShortCode(code) {
    return localRepo.getByShortCode(code)
  },
  async listParents(uid) {
    return localRepo.parentsOf(uid)
  },
  async listDocs(section) {
    return selectDocs(section)
  },
  async getStructure(uid) {
    const doc = localRepo.get(uid)
    if (!doc || doc.typeName !== "应用结构" || !isAppStructureContent(doc.content)) return null
    return {
      uid: doc.uid,
      kind: "template",
      typeName: "应用结构",
      title: doc.title,
      slots: doc.content.slots,
      regions: doc.content.regions
    }
  },
  async getModuleDef(key) {
    for (const doc of localRepo.systemDocs()) {
      if (doc.typeName !== "模块" || !isModuleDefContent(doc.content)) continue
      if (doc.content.key !== key) continue
      return {
        uid: doc.uid,
        kind: "widget",
        typeName: "模块",
        key,
        title: doc.title,
        description: doc.summary,
        part: doc.content.part,
        props: doc.content.props,
        reads: doc.content.reads,
        commands: doc.content.commands,
        data: doc.content.data
      }
    }
    return null
  },
  async listWidgetDefs() {
    return localRepo
      .systemDocs()
      .flatMap((doc) =>
        doc.typeName === "组件" && isWidgetDefContent(doc.content) ? [doc.content] : []
      )
  },
  async listApps(keys) {
    const apps = localRepo.appDocs().flatMap((doc) => toApp(doc) ?? [])
    if (!keys) return apps
    return keys.flatMap((key) => apps.filter((app) => app.key === key))
  },
  async listTags() {
    const alive = localRepo.userDocs().filter((doc) => !doc.trashed)
    return countBy(alive.flatMap((doc) => doc.tags))
  },
  async getMyStats() {
    const alive = localRepo.userDocs().filter((doc) => !doc.trashed)
    return {
      docCount: alive.length,
      spaceCount: localRepo.spaces().length,
      knowledgeCount: alive.filter((doc) => doc.kind === "knowledge").length,
      favoriteCount: alive.filter((doc) => doc.favorite).length,
      inboxCount: alive.filter((doc) => doc.inInbox).length,
      byType: countBy(alive.map((doc) => doc.typeName ?? "文档")),
      topTags: countBy(alive.flatMap((doc) => doc.tags)),
      recent: selectDocs("recent").slice(0, 5),
      learning: SDOC_SAMPLE_LEARNING
    }
  },
  async saveDocSource(uid, source) {
    return localRepo.saveSource(uid, source)
  },
  async resetDocSource(uid) {
    localRepo.resetSource(uid)
  },
  async isDocSourceModified(uid) {
    return localRepo.isOverridden(uid)
  }
}

export const localAssetResolver: AssetResolver = {
  resolve: sdocMedia
}
