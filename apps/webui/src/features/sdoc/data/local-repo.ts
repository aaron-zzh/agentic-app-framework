/**
 * 本地文档仓库：后端（AAF-134）就绪前的文档真理源。已冻结：内置文档以后端 resources/sdoc/builtin/ 的 Markdown 为唯一来源，
 * data/ 不再新增或修改内置文档，前端改用 GraphQL 文档解析器后与本文件一并删除。只做两件事：
 * 汇总 data/ 下的完整文档，叠加用户在画板「源码」视图中保存的修改（localStorage，按 uid 覆盖，可恢复默认）。
 * 文档本身（元数据、内容、包含关系）都在 data/ 各文件里写完整，这里不补字段。
 * 保存时按文档类型校验：业务类型用类型文档对应的 zod（SDOC_TYPE_SCHEMAS），模块与组件用定义文档的校验函数。
 * 只经 DocResolver 访问，界面通过 TanStack Query 读取，不进 Zustand。
 *
 * 文档分组：
 * - 用户文档：普通文档与空间（最近、收藏、标签等目录的查询范围）；
 * - 应用文档：typeName 为「应用」的模板；
 * - 座舱文档：数字座舱应用文档、导航区、目录、类型、模块定义与组件定义（「设置」目录列出）。
 * 组织规则见 docs/design/sdoc/cockpit.md「文档组织规则」。
 *
 * @author AaronZZH & Kiro
 */

import {
  isModuleDefContent,
  isWidgetDefContent,
  widgetImplementationError
} from "../runtime/structure"
import { issueText } from "../sense-ui/core/schema"
import { COCKPIT_APP_DOC } from "./cockpit"
import { COMING_SOON_DOC } from "./coming-soon"
import {
  SDOC_APP_DOCS,
  SDOC_DIRECTORIES,
  SDOC_DOCS,
  SDOC_SPACES,
  type SdocDocSummary
} from "./fixtures"
import { SDOC_FOLDER_DOCS } from "./folders"
import { COCKPIT_GUIDE_DOC } from "./guide"
import { importedDocs } from "./imported-docs"
import { SDOC_MODULE_DOCS } from "./module-defs"
import { COCKPIT_NAV_DOC } from "./nav"
import { PRESENTATION_SYSTEM_DOCS, SAMPLE_PRESENTATION_DOC } from "./presentation"
import { SDOC_TEMPLATE_DOCS } from "./templates"
import { SDOC_TYPE_DOCS, SDOC_TYPE_SCHEMAS } from "./types"
import { SDOC_WIDGET_DOCS } from "./widget-defs"
import { WORKSPACE_DOC } from "./workspace"

const OVERRIDES_KEY = "aaf-sdoc-local-docs"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** 本地修改：内容层，以及有视图层的文档的视图层 */
interface ContentOverride {
  content: unknown
  layouts?: Record<string, unknown>
  updatedAt: string
}

const SYSTEM_DOCS: SdocDocSummary[] = [
  ...SDOC_FOLDER_DOCS,
  COCKPIT_APP_DOC,
  COCKPIT_NAV_DOC,
  WORKSPACE_DOC,
  COCKPIT_GUIDE_DOC,
  ...SDOC_DIRECTORIES,
  ...SDOC_TYPE_DOCS,
  ...SDOC_MODULE_DOCS,
  ...SDOC_WIDGET_DOCS,
  ...PRESENTATION_SYSTEM_DOCS,
  ...SDOC_TEMPLATE_DOCS,
  COMING_SOON_DOC
]

/** 定义文档（模块、组件）的校验：它们的形状尚未写成类型文档，由代码校验 */
const DEFINITION_VALIDATORS: Record<string, (content: unknown) => string | null> = {
  模块: (content) =>
    isModuleDefContent(content) ? null : "模块需要 key、part 字符串与合法的 props 定义",
  组件: (content) => {
    if (isRecord(content)) {
      const implementationError = widgetImplementationError(content)
      if (implementationError) return implementationError
    }
    return isWidgetDefContent(content)
      ? null
      : "组件需要 key、合法的 tier（container、atom、composite）、props 与 actions 定义，" +
          "behaviors 的值须为字符串"
  },
  类型: () => "类型文档由代码中的 zod 生成，不能在源码视图修改"
}

/**
 * 按文档类型校验内容层与视图层，返回错误说明：业务类型按类型文档的 zod，定义文档按校验函数；
 * 没有类型定义的文档不校验。后端校验库接入前的最小校验，避免改坏座舱。
 */
function validateSource(
  doc: SdocDocSummary,
  content: unknown,
  layouts: Record<string, unknown> | undefined
): string | null {
  if (!doc.typeName) return null
  const schemas = SDOC_TYPE_SCHEMAS.get(doc.typeName)
  if (schemas) {
    const parsedContent = schemas.content.safeParse(content)
    if (!parsedContent.success) return `内容层不合法：${issueText(parsedContent.error)}`
    if (schemas.layouts) {
      const parsedLayouts = schemas.layouts.safeParse(layouts)
      if (!parsedLayouts.success) return `视图层不合法：${issueText(parsedLayouts.error)}`
    }
    return null
  }
  return DEFINITION_VALIDATORS[doc.typeName]?.(content) ?? null
}
function readOverrides(): Record<string, ContentOverride> {
  if (typeof window === "undefined") return {}
  try {
    const raw = window.localStorage.getItem(OVERRIDES_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, ContentOverride>)
      : {}
  } catch {
    return {}
  }
}

function writeOverrides(overrides: Record<string, ContentOverride>): void {
  window.localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides))
}

function withOverride(doc: SdocDocSummary, overrides: Record<string, ContentOverride>) {
  const override = overrides[doc.uid]
  if (!override) return doc
  return {
    ...doc,
    content: override.content,
    layouts: override.layouts ?? doc.layouts,
    updatedAt: override.updatedAt
  }
}

function apply(docs: SdocDocSummary[]): SdocDocSummary[] {
  const overrides = readOverrides()
  return docs.map((doc) => withOverride(doc, overrides))
}

const BUILTIN_DOCS: SdocDocSummary[] = [
  ...SDOC_DOCS,
  SAMPLE_PRESENTATION_DOC,
  ...SDOC_SPACES,
  ...SDOC_APP_DOCS,
  ...SYSTEM_DOCS
]

/** 导入生成的演示，最近导入的在前 */
function importedPresentations(): SdocDocSummary[] {
  return importedDocs.list().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export const localRepo = {
  /** 普通文档（不含空间）：内置文档、示例演示，以及导入或从模板新建的文档 */
  userDocs: () => [...apply([...SDOC_DOCS, SAMPLE_PRESENTATION_DOC]), ...importedPresentations()],
  spaces: () => apply(SDOC_SPACES),
  appDocs: () => apply(SDOC_APP_DOCS),
  systemDocs: () => apply(SYSTEM_DOCS),

  /** 包含该文档的父文档（按 contains 反查） */
  parentsOf(uid: string): SdocDocSummary[] {
    return [...apply(BUILTIN_DOCS), ...importedDocs.list()].filter((doc) =>
      doc.contains?.includes(uid)
    )
  },

  get(uid: string): SdocDocSummary | null {
    const doc = BUILTIN_DOCS.find((item) => item.uid === uid)
    return doc ? withOverride(doc, readOverrides()) : importedDocs.get(uid)
  },

  /** 按短码取文档（短码与 uid 一一对应，生成后不变） */
  getByShortCode(code: string): SdocDocSummary | null {
    const doc = BUILTIN_DOCS.find((item) => item.shortCode === code)
    if (doc) return withOverride(doc, readOverrides())
    return importedDocs.list().find((item) => item.shortCode === code) ?? null
  },

  /** 短码是否已被占用（新建文档生成短码时避开） */
  isShortCodeTaken(code: string): boolean {
    return (
      BUILTIN_DOCS.some((doc) => doc.shortCode === code) ||
      importedDocs.list().some((doc) => doc.shortCode === code)
    )
  },

  /** 新建文档（如导入课件生成的演示）：逐份按类型校验，任何一份不合法都不写入 */
  createDocs(docs: SdocDocSummary[]): void {
    for (const doc of docs) {
      if (localRepo.get(doc.uid)) throw new Error(`${doc.title}：uid 已存在`)
      if (localRepo.isShortCodeTaken(doc.shortCode)) throw new Error(`${doc.title}：短码已被占用`)
      const error = validateSource(doc, doc.content, doc.layouts)
      if (error) throw new Error(`${doc.title}：${error}`)
    }
    importedDocs.put(docs)
  },

  /** 改文档的内容层（如演示的讲稿与配音），按类型校验：新建的文档直接改写，内置文档记为本地修改 */
  updateContent(uid: string, content: unknown): SdocDocSummary {
    const builtin = localRepo.get(uid)
    const doc = importedDocs.get(uid) ?? builtin
    if (!doc) throw new Error("文档不存在")
    const error = validateSource(doc, content, doc.layouts)
    if (error) throw new Error(error)
    if (importedDocs.get(uid)) return importedDocs.updateContent(uid, content)
    const overrides = readOverrides()
    const updatedAt = new Date().toISOString()
    overrides[uid] = doc.layouts
      ? { content, layouts: doc.layouts, updatedAt }
      : { content, updatedAt }
    writeOverrides(overrides)
    return { ...doc, content, updatedAt }
  },

  /** 删除新建的文档；内置文档不能删除 */
  deleteDocs(uids: readonly string[]): void {
    importedDocs.remove(uids)
  },

  /** 源码是否被本地修改过 */
  isOverridden(uid: string): boolean {
    return uid in readOverrides()
  },

  /**
   * 保存源码（见 docSource）：有视图层的文档须为 { content, layouts }，否则为内容层本身；
   * 形状不合法时抛出带说明的错误。
   */
  saveSource(uid: string, source: unknown): SdocDocSummary {
    const doc = BUILTIN_DOCS.find((item) => item.uid === uid)
    // 新建的文档没有内置版本，源码直接改写内容层
    if (!doc) return localRepo.updateContent(uid, source)
    let content: unknown = source
    let layouts: Record<string, unknown> | undefined
    if (doc.layouts !== undefined) {
      if (!isRecord(source) || !isRecord(source.layouts) || !("content" in source)) {
        throw new Error("该文档有视图层，源码须为 { content, layouts }")
      }
      content = source.content
      layouts = source.layouts
    }
    const error = validateSource(doc, content, layouts)
    if (error) throw new Error(error)
    const overrides = readOverrides()
    overrides[uid] = layouts
      ? { content, layouts, updatedAt: new Date().toISOString() }
      : { content, updatedAt: new Date().toISOString() }
    writeOverrides(overrides)
    return withOverride(doc, overrides)
  },

  /** 恢复内置的内容层与视图层 */
  resetSource(uid: string): void {
    const overrides = readOverrides()
    delete overrides[uid]
    writeOverrides(overrides)
  }
}
