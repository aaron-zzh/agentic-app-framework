/**
 * 文档解析的 GraphQL 实现：读路径经后端 sdocDocs 查询（schema 见 apps/service/.../graphql/sdoc.graphqls）。
 * 类型按后端返回的 type.lineage 判断（见 doc-types.ts），不按类型名。
 *
 * 两套字段：
 * - 摘要（SUMMARY）：文档头与投影层的 summary / icon / tags，类型只取判断用的字段；不取快照 doc，
 *   因此 content、layouts、contains、meta、defaultView、spaceUid 为 undefined，views 为空数组；
 * - 完整（FULL）：另取快照 doc 与类型的 contentSchema / layoutsSchema / fields。
 * 合并窗口（BATCH_WINDOW_MS，10ms）内的单篇读取按字段集合并为一次 sdocDocs(filter: { refs }) 请求（见 createDocBatcher），
 * 只合并进行中的请求，缓存仍由 TanStack Query 负责。
 * 读取不记「打开」；画板真正显示文档时调 markDocOpened（后端 markSdocDocOpened）。
 * 复制为本人文档经 copySdocDoc，返回的新文档取完整字段。
 * 写路径：
 * - 保存源码（saveDocSource，来源 SOURCE）与改内容层（updateDocContent，来源 EDIT）经 saveSdocVersion：
 *   元数据由 metaOf 以基线文档的快照元数据原样（docMeta）为底、盖上映射字段整份提交（基线须为完整文档），
 *   基线版本号取基线文档的 versionNo，每次保存一个新幂等键；
 *   后端返回 CONFLICT 时 reject SdocConflictError（不自动覆盖）；
 * - 新建经 createSdocDocs（整批成功或整批失败，短码由后端生成），meta.template 作派生来源 derivedFrom；
 * - 移入垃圾箱、恢复、彻底删除经 trashSdocDocs / restoreSdocDocs / deleteSdocDocs，收藏与收集箱经 setSdocDocUserState。
 * 版本历史：列表经 sdocVersions（不取版本内容 doc），单个版本的整份文档经 sdocVersion（较重，按版本读取）。
 * 异步任务：提交导入经 submitSdocImport，提交讲稿、配音、数字人经 submitSdocMedia，提交导出视频经 submitSdocExport，重试、取消经 retrySdocJob / cancelSdocJob，读取经 sdocJob / sdocJobs；
 * 任务的结果文档只取摘要字段。
 * 视频视图（AAF-148）：文档里的视频经 sdocDocVideos，所在系列经 sdocDocSeries。
 * 内置文档只读，修改须先创建副本（后端 FORBIDDEN）。
 *
 * @example
 * const doc = await graphqlDocResolver.getDoc(uid)
 * const summary = await graphqlDocResolver.getDocSummary(shortCode)
 * const saved = await graphqlDocResolver.saveDocSource(doc, source)
 *
 * @author AaronZZH & Kiro
 */

import { ApiError } from "@/lib/api/errors"
import { graphqlRequest } from "@/lib/api/graphql/client"
import {
  SDOC_SAMPLE_LEARNING,
  type SdocApp,
  type SdocDocMeta,
  type SdocDocSummary,
  type SdocDocType,
  type SdocKind
} from "../data/fixtures"
import { viewDefContentSchema } from "./content-schemas"
import { isOfType, SDOC_TYPE_CODES } from "./doc-types"
import {
  type DocResolver,
  SdocConflictError,
  type SdocCourseEstimate,
  type SdocDocSeries,
  type SdocDocVideo,
  type SdocJob,
  type SdocJobKind,
  type SdocJobStatus,
  type SdocVersionAuthorType,
  type SdocVersionSource,
  type SdocVersionSummary,
  type SdocVideoPage
} from "./resolvers"
import {
  isAppStructureContent,
  isModuleDefContent,
  isWidgetDefContent,
  type ModuleDefDoc,
  type SdocListSection
} from "./structure"

/** 单次列表的条数：后端上限 200，分页待列表接入滚动加载后再做 */
const PAGE_SIZE = 200

/** 一次按引用批量读取的上限（后端 refs 至多 200 个） */
const MAX_REFS = 200

/**
 * 合并窗口（毫秒）：窗口内发起的单篇读取合并为一次请求。
 * 依赖前一次读取结果的读取（如先读摘要再读完整文档）在不同的 React 提交里发起，微任务合并不到；
 * 代价是每批首个读取最多晚 10ms 发出。
 */
const BATCH_WINDOW_MS = 10

/** 前端分区 → 后端 SdocDocSection 枚举 */
const SECTION_ENUM: Record<SdocListSection, string> = {
  spaces: "SPACES",
  mine: "MINE",
  recent: "RECENT",
  tags: "TAGS",
  favorites: "FAVORITES",
  inbox: "INBOX",
  trash: "TRASH",
  apps: "APPS",
  system: "SYSTEM"
}

const SDOC_KINDS: ReadonlySet<string> = new Set<SdocKind>([
  "document",
  "template",
  "space",
  "knowledge",
  "annotation",
  "widget",
  "plugin",
  "type"
])

function isSdocKind(value: string): value is SdocKind {
  return SDOC_KINDS.has(value)
}

/**
 * 快照中不属于元数据的顶层键：身份层、内容层与视图层（由引擎重写或单独提交），以及本人或存储状态。
 * 与后端 SdocDocWriteService 的 IDENTITY_KEYS、STATE_KEYS 保持一致，改动须同步两边。
 */
const NON_META_KEYS: ReadonlySet<string> = new Set([
  // IDENTITY_KEYS
  "uid",
  "shortCode",
  "kind",
  "typeName",
  "content",
  "layouts",
  // STATE_KEYS
  "favorite",
  "inInbox",
  "trashed",
  "revision",
  "updatedAt",
  "status"
])

/** 快照 → 元数据原样：去掉 NON_META_KEYS 后的全部顶层键 */
function docMetaOf(body: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(body).filter(([key]) => !NON_META_KEYS.has(key)))
}

/** 两套字段共用的文档头：本人状态与投影层摘要 */
const HEADER_FIELDS = `
    uid
    shortCode
    kind
    typeName
    title
    summary
    icon
    tags
    builtin
    status
    versionNo
    updatedAt
    favorite
    inInbox
    owned
`

/** 摘要字段：不取快照 doc，类型只取判断用的字段 */
const SUMMARY_FIELDS = `
  fragment SdocDocSummaryFields on SdocDoc {
    ${HEADER_FIELDS}
    type { uid shortCode title typeName baseKind lineage views }
  }
`

/** 完整字段：另取快照 doc 与类型的内容层、视图层 schema 和字段定义 */
const FULL_FIELDS = `
  fragment SdocDocFullFields on SdocDoc {
    ${HEADER_FIELDS}
    doc
    type {
      uid
      shortCode
      title
      typeName
      baseKind
      lineage
      views
      contentSchema
      layoutsSchema
      fields
    }
  }
`

const SUMMARY_BATCH_QUERY = `
  query SdocDocSummaries($refs: [String!]!, $first: Int) {
    sdocDocs(filter: { refs: $refs }, first: $first) { items { ...SdocDocSummaryFields } }
  }
  ${SUMMARY_FIELDS}
`

const FULL_BATCH_QUERY = `
  query SdocDocFulls($refs: [String!]!, $first: Int) {
    sdocDocs(filter: { refs: $refs }, first: $first) { items { ...SdocDocFullFields } }
  }
  ${FULL_FIELDS}
`

const PARENTS_QUERY = `
  query SdocDocParents($ref: String!) {
    sdocDoc(ref: $ref) { parents { ...SdocDocSummaryFields } }
  }
  ${SUMMARY_FIELDS}
`

const SUMMARY_DOCS_QUERY = `
  query SdocDocSummaryList($filter: SdocDocFilter, $first: Int, $offset: Int) {
    sdocDocs(filter: $filter, first: $first, offset: $offset) { items { ...SdocDocSummaryFields } }
  }
  ${SUMMARY_FIELDS}
`

const FULL_DOCS_QUERY = `
  query SdocDocFullList($filter: SdocDocFilter, $first: Int, $offset: Int) {
    sdocDocs(filter: $filter, first: $first, offset: $offset) { items { ...SdocDocFullFields } }
  }
  ${FULL_FIELDS}
`

/** 个人统计：最近分区的一页摘要与各分区总数，一次请求取回 */
const MY_STATS_QUERY = `
  query SdocMyStats($first: Int) {
    recent: sdocDocs(filter: { section: RECENT }, first: $first) {
      total
      items { ...SdocDocSummaryFields }
    }
    spaces: sdocDocs(filter: { section: SPACES }, first: 1) { total }
    favorites: sdocDocs(filter: { section: FAVORITES }, first: 1) { total }
    inbox: sdocDocs(filter: { section: INBOX }, first: 1) { total }
  }
  ${SUMMARY_FIELDS}
`

const MARK_OPENED_MUTATION = `
  mutation MarkSdocDocOpened($ref: String!) {
    markSdocDocOpened(ref: $ref)
  }
`

/** 复制为本人的私有文档：返回新文档的完整字段，画板直接打开 */
const COPY_DOC_MUTATION = `
  mutation CopySdocDoc($ref: String!, $title: String) {
    copySdocDoc(ref: $ref, title: $title) { ...SdocDocFullFields }
  }
  ${FULL_FIELDS}
`

/** 新建本人私有文档：返回新文档的完整字段（含后端生成的短码） */
const CREATE_DOCS_MUTATION = `
  mutation CreateSdocDocs($inputs: [SdocDocCreateInput!]!) {
    createSdocDocs(inputs: $inputs) { ...SdocDocFullFields }
  }
  ${FULL_FIELDS}
`

/** 保存新版本：返回保存后的完整字段，写回完整文档缓存 */
const SAVE_VERSION_MUTATION = `
  mutation SaveSdocVersion($input: SdocDocSaveInput!) {
    saveSdocVersion(input: $input) { ...SdocDocFullFields }
  }
  ${FULL_FIELDS}
`

const TRASH_DOCS_MUTATION = `
  mutation TrashSdocDocs($refs: [String!]!) { trashSdocDocs(refs: $refs) }
`

const RESTORE_DOCS_MUTATION = `
  mutation RestoreSdocDocs($refs: [String!]!) { restoreSdocDocs(refs: $refs) }
`

const DELETE_DOCS_MUTATION = `
  mutation DeleteSdocDocs($refs: [String!]!) { deleteSdocDocs(refs: $refs) }
`

/** 收藏、收集箱：返回摘要字段（本人状态在文档头） */
const SET_USER_STATE_MUTATION = `
  mutation SetSdocDocUserState($ref: String!, $favorite: Boolean, $inInbox: Boolean) {
    setSdocDocUserState(ref: $ref, favorite: $favorite, inInbox: $inInbox) { ...SdocDocSummaryFields }
  }
  ${SUMMARY_FIELDS}
`

/** 保存新版本时的版本来源：SOURCE 源码视图，EDIT 内容编辑 */
type SdocSaveSource = "EDIT" | "SOURCE"

/** 版本列表一页的条数（后端默认 20） */
const VERSION_PAGE_SIZE = 20

/** 版本列表：不取版本内容 doc（由后端按版本对象树拼装，较重） */
const VERSIONS_QUERY = `
  query SdocVersions($ref: String!, $first: Int, $offset: Int) {
    sdocVersions(ref: $ref, first: $first, offset: $offset) {
      total
      items { versionNo current source authorType authorId createdAt }
    }
  }
`

/** 单个版本的整份文档 */
const VERSION_DOC_QUERY = `
  query SdocVersion($ref: String!, $versionNo: Int!) {
    sdocVersion(ref: $ref, versionNo: $versionNo) { doc }
  }
`

/** 异步任务字段：结果文档只取摘要 */
const JOB_FIELDS = `
  fragment SdocJobFields on SdocJob {
    uid
    kind
    status
    progress
    step
    input
    targetDoc { ...SdocDocSummaryFields }
    result
    report
    failureMessage
    createdAt
    updatedAt
  }
  ${SUMMARY_FIELDS}
`

const SUBMIT_IMPORT_MUTATION = `
  mutation SubmitSdocImport($input: SdocImportInput!) {
    submitSdocImport(input: $input) { ...SdocJobFields }
  }
  ${JOB_FIELDS}
`

const SUBMIT_MEDIA_MUTATION = `
  mutation SubmitSdocMedia($input: SdocMediaInput!) {
    submitSdocMedia(input: $input) { ...SdocJobFields }
  }
  ${JOB_FIELDS}
`

const ESTIMATE_COURSE_QUERY = `
  query EstimateSdocCourse($target: String!, $pages: [Int!], $reviewedOnly: Boolean) {
    estimateSdocCourse(target: $target, pages: $pages, reviewedOnly: $reviewedOnly) {
      pages
      narrationSeconds
      avatarSeconds
      credits
    }
  }
`

const SUBMIT_EXPORT_MUTATION = `
  mutation SubmitSdocExport($input: SdocExportInput!) {
    submitSdocExport(input: $input) { ...SdocJobFields }
  }
  ${JOB_FIELDS}
`

const RETRY_JOB_MUTATION = `
  mutation RetrySdocJob($uid: ID!) {
    retrySdocJob(uid: $uid) { ...SdocJobFields }
  }
  ${JOB_FIELDS}
`

const CANCEL_JOB_MUTATION = `
  mutation CancelSdocJob($uid: ID!) {
    cancelSdocJob(uid: $uid) { ...SdocJobFields }
  }
  ${JOB_FIELDS}
`

const JOB_QUERY = `
  query SdocJob($uid: ID!) {
    sdocJob(uid: $uid) { ...SdocJobFields }
  }
  ${JOB_FIELDS}
`

const JOBS_QUERY = `
  query SdocJobs($kinds: [SdocJobKind!], $active: Boolean, $first: Int) {
    sdocJobs(kinds: $kinds, active: $active, first: $first) { ...SdocJobFields }
  }
  ${JOB_FIELDS}
`

const DOC_VIDEOS_QUERY = `
  query SdocDocVideos($target: String!) {
    sdocDocVideos(target: $target) {
      source
      unitId
      fileId
      url
      title
      durationMs
      versionNo
      current
      pages { index startMs }
    }
  }
`

const DOC_SERIES_QUERY = `
  query SdocDocSeries($target: String!) {
    sdocDocSeries(target: $target) {
      container { uid title typeName }
      items { uid title typeName hasVideo current }
    }
  }
`

/** 后端 SdocDocVideo */
interface SdocDocVideoNode {
  source: string
  unitId: string | null
  fileId: string | number | null
  url: string | null
  title: string | null
  durationMs: number | null
  versionNo: number | null
  current: boolean
  pages: SdocVideoPage[] | null
}

/** 后端 SdocDocSeries */
interface SdocDocSeriesNode {
  container: { uid: string; title: string; typeName: string | null } | null
  items: {
    uid: string
    title: string
    typeName: string | null
    hasVideo: boolean
    current: boolean
  }[]
}

function toDocVideo(node: SdocDocVideoNode): SdocDocVideo {
  const fileId = typeof node.fileId === "number" ? String(node.fileId) : (node.fileId ?? undefined)
  return {
    // 来源按小写比较（GraphQL 枚举可能为大写）
    source: node.source.toLowerCase() === "export" ? "export" : "content",
    unitId: node.unitId ?? undefined,
    fileId: fileId || undefined,
    url: node.url ?? "",
    title: node.title ?? "",
    durationMs: node.durationMs ?? undefined,
    versionNo: node.versionNo ?? undefined,
    current: node.current,
    pages: node.pages ?? undefined
  }
}

function toDocSeries(node: SdocDocSeriesNode): SdocDocSeries {
  return {
    container: node.container
      ? {
          uid: node.container.uid,
          title: node.container.title,
          typeName: node.container.typeName ?? ""
        }
      : null,
    items: node.items.map((item) => ({ ...item, typeName: item.typeName ?? "" }))
  }
}

/** 后端 SdocJob */
interface SdocJobNode {
  uid: string
  kind: SdocJobKind
  status: SdocJobStatus
  progress: number
  step: string | null
  input: unknown
  targetDoc: SdocSummaryNode | null
  result: unknown
  report: unknown
  failureMessage: string | null
  createdAt: string
  updatedAt: string
}

function toJob(node: SdocJobNode): SdocJob {
  return {
    uid: node.uid,
    kind: node.kind,
    status: node.status,
    progress: node.progress,
    step: node.step ?? undefined,
    input: isRecord(node.input) ? node.input : {},
    targetDoc: node.targetDoc ? toSummary(node.targetDoc) : undefined,
    result: isRecord(node.result) ? node.result : undefined,
    report: isRecord(node.report) ? node.report : undefined,
    failureMessage: node.failureMessage ?? undefined,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt
  }
}

/** 后端 SdocVersion 的列表字段 */
interface SdocVersionNode {
  versionNo: number
  current: boolean
  source: SdocVersionSource
  authorType: SdocVersionAuthorType
  authorId: string | null
  createdAt: string
}

function toVersionSummary(node: SdocVersionNode): SdocVersionSummary {
  return {
    versionNo: node.versionNo,
    current: node.current,
    source: node.source,
    authorType: node.authorType,
    authorId: node.authorId ?? undefined,
    createdAt: node.createdAt
  }
}

/** 后端 SdocDoc 的文档头字段（HEADER_FIELDS） */
interface SdocHeaderNode {
  uid: string
  shortCode: string
  kind: string
  typeName: string | null
  title: string
  summary: string
  icon: string | null
  tags: string[]
  builtin: boolean
  status: string
  versionNo: number
  updatedAt: string | null
  favorite: boolean
  inInbox: boolean
  owned: boolean
}

/** 摘要字段取回的文档 */
interface SdocSummaryNode extends SdocHeaderNode {
  type: Pick<
    SdocDocType,
    "uid" | "shortCode" | "title" | "typeName" | "baseKind" | "lineage" | "views"
  > | null
}

/** 完整字段取回的文档 */
interface SdocFullNode extends SdocHeaderNode {
  doc: unknown
  type: Required<SdocDocType> | null
}

interface SdocDocFilter {
  section?: string
  type?: string
  parent?: string
  tag?: string
  refs?: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function stringOf(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function stringsOf(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((item): item is string => typeof item === "string")
    ? value
    : undefined
}

/**
 * 文档头 → 两套映射共用的部分：摘要、图标、标签取投影层顶层字段；
 * 收藏、收集箱、删除状态与更新时间是本人或存储状态，只取顶层字段。
 */
function headerOf(
  node: SdocHeaderNode
): Omit<SdocDocSummary, "type" | "views" | "content" | "layouts" | "contains" | "meta"> {
  return {
    uid: node.uid,
    shortCode: node.shortCode,
    title: node.title,
    kind: isSdocKind(node.kind) ? node.kind : "document",
    typeName: node.typeName ?? undefined,
    summary: node.summary,
    icon: node.icon ?? undefined,
    tags: node.tags,
    builtin: node.builtin,
    favorite: node.favorite,
    inInbox: node.inInbox,
    owned: node.owned,
    trashed: node.status === "TRASHED",
    updatedAt: node.updatedAt ?? "",
    versionNo: node.versionNo
  }
}

/** 摘要字段 → 文档摘要：没有快照，内容层、视图层等为 undefined，views 为空数组 */
function toSummary(node: SdocSummaryNode): SdocDocSummary {
  return { ...headerOf(node), type: node.type ?? undefined, views: [] }
}

/** 完整字段 → 文档：内容、视图、元数据等取自快照 doc（快照里的本人状态字段忽略），另存元数据原样 docMeta */
function toFull(node: SdocFullNode): SdocDocSummary {
  const body = isRecord(node.doc) ? node.doc : {}
  return {
    ...headerOf(node),
    type: node.type ?? undefined,
    spaceUid: stringOf(body.spaceUid),
    views: stringsOf(body.views) ?? [],
    defaultView: stringOf(body.defaultView),
    content: body.content,
    layouts: isRecord(body.layouts) ? body.layouts : undefined,
    contains: stringsOf(body.contains),
    // 元数据层的字段由模板等处按需读取，形状由写入方保证
    meta: isRecord(body.meta) ? (body.meta as SdocDocMeta) : undefined,
    docMeta: docMetaOf(body)
  }
}

interface Waiter {
  resolve: (doc: SdocDocSummary | null) => void
  reject: (error: unknown) => void
}

/**
 * 单篇读取的合并器：合并窗口（BATCH_WINDOW_MS）内按 uid 或短码发起的读取收集起来，合并为 sdocDocs(filter: { refs }) 请求
 * （超过 MAX_REFS 时分块），按 uid 或短码把结果分给各调用方，找不到的为 null。
 * 每批只有一个计时器：批次的首个读取启动它，到期后清空待发批次再发请求。
 * 只合并进行中的请求，不保存结果；缓存由 TanStack Query 负责。
 */
function createDocBatcher<N extends SdocHeaderNode>(
  query: string,
  map: (node: N) => SdocDocSummary
): (ref: string) => Promise<SdocDocSummary | null> {
  let pending: Map<string, Waiter[]> | null = null

  async function requestChunk(chunk: string[], batch: Map<string, Waiter[]>) {
    try {
      const data = await graphqlRequest<{ sdocDocs: { items: N[] } }>(query, {
        refs: chunk,
        first: chunk.length
      })
      const found = new Map<string, SdocDocSummary>()
      for (const node of data.sdocDocs.items) {
        const doc = map(node)
        found.set(node.uid, doc)
        found.set(node.shortCode, doc)
      }
      for (const ref of chunk) {
        for (const waiter of batch.get(ref) ?? []) waiter.resolve(found.get(ref) ?? null)
      }
    } catch (error) {
      for (const ref of chunk) {
        for (const waiter of batch.get(ref) ?? []) waiter.reject(error)
      }
    }
  }

  function flush(batch: Map<string, Waiter[]>) {
    const refs = [...batch.keys()]
    for (let start = 0; start < refs.length; start += MAX_REFS) {
      void requestChunk(refs.slice(start, start + MAX_REFS), batch)
    }
  }

  return (ref) =>
    new Promise<SdocDocSummary | null>((resolve, reject) => {
      let batch = pending
      if (!batch) {
        const created = new Map<string, Waiter[]>()
        batch = created
        pending = created
        setTimeout(() => {
          pending = null
          flush(created)
        }, BATCH_WINDOW_MS)
      }
      const waiters = batch.get(ref) ?? []
      waiters.push({ resolve, reject })
      batch.set(ref, waiters)
    })
}

const fetchSummary = createDocBatcher<SdocSummaryNode>(SUMMARY_BATCH_QUERY, toSummary)
const fetchFull = createDocBatcher<SdocFullNode>(FULL_BATCH_QUERY, toFull)

async function fetchSummaries(filter: SdocDocFilter): Promise<SdocDocSummary[]> {
  const data = await graphqlRequest<{ sdocDocs: { items: SdocSummaryNode[] } }>(
    SUMMARY_DOCS_QUERY,
    { filter, first: PAGE_SIZE, offset: 0 }
  )
  return data.sdocDocs.items.map(toSummary)
}

async function fetchFulls(filter: SdocDocFilter): Promise<SdocDocSummary[]> {
  const data = await graphqlRequest<{ sdocDocs: { items: SdocFullNode[] } }>(FULL_DOCS_QUERY, {
    filter,
    first: PAGE_SIZE,
    offset: 0
  })
  return data.sdocDocs.items.map(toFull)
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
    uid: doc.uid,
    key,
    name: doc.title,
    description: doc.summary,
    icon: doc.icon ?? "square",
    href: typeof href === "string" ? href : undefined
  }
}

/** 模块文档 → 模块定义；内容不是模块定义形状时跳过 */
function toModuleDef(doc: SdocDocSummary): ModuleDefDoc | null {
  if (!isModuleDefContent(doc.content)) return null
  return {
    uid: doc.uid,
    kind: "widget",
    typeName: "模块",
    key: doc.content.key,
    title: doc.title,
    description: doc.summary,
    part: doc.content.part,
    props: doc.content.props,
    reads: doc.content.reads,
    commands: doc.content.commands,
    data: doc.content.data
  }
}

/**
 * 文档的元数据（保存与新建时整份提交，后端整份替换）：以快照元数据原样 docMeta 为底，
 * 再盖上映射字段（标题、摘要、图标、标签、视图、默认视图、包含关系、元数据层与所属空间），
 * 经映射字段做的修改优先，前端未映射的键原样带回。映射字段为 undefined 时该键不提交（JSON 序列化丢弃）。
 * 新建草稿没有 docMeta，只提交映射字段。
 */
function metaOf(doc: SdocDocSummary): Record<string, unknown> {
  return {
    ...doc.docMeta,
    title: doc.title,
    summary: doc.summary,
    icon: doc.icon,
    tags: doc.tags,
    views: doc.views,
    defaultView: doc.defaultView,
    contains: doc.contains,
    meta: doc.meta,
    spaceUid: doc.spaceUid
  }
}

/** 源码视图的文本 → 内容层与视图层（与 docSource 对应）：有视图层的文档须为 { content, layouts } */
function splitSource(
  base: SdocDocSummary,
  source: unknown
): { content: unknown; layouts: Record<string, unknown> | undefined } {
  if (base.layouts === undefined) return { content: source, layouts: undefined }
  if (!isRecord(source) || !isRecord(source.layouts) || !("content" in source)) {
    throw new Error("该文档有视图层，源码须为 { content, layouts }")
  }
  return { content: source.content, layouts: source.layouts }
}

/** GraphQL 错误中的保存冲突（extensions.code = CONFLICT）；不是冲突时为 null */
function conflictOf(error: unknown): SdocConflictError | null {
  if (!(error instanceof ApiError) || !Array.isArray(error.data)) return null
  for (const item of error.data) {
    if (isRecord(item) && isRecord(item.extensions) && item.extensions.code === "CONFLICT") {
      return new SdocConflictError(stringOf(item.message) ?? error.message)
    }
  }
  return null
}

/**
 * 保存一个新版本：元数据沿用 base，基线为 base 的版本号；每次调用一个新的幂等键。
 * base 须为完整文档（有 docMeta）：后端整份替换元数据，以摘要为基线会丢掉未映射的键，故直接拒绝；
 * 保存 hook 的基线取自完整文档缓存 doc(uid)（见 data/queries.ts 的 baseDocOf），正常不会触发。
 */
async function saveVersion(
  base: SdocDocSummary,
  body: { content: unknown; layouts: Record<string, unknown> | undefined },
  source: SdocSaveSource
): Promise<SdocDocSummary> {
  if (base.versionNo === undefined) throw new Error("文档尚未保存过，不能保存新版本")
  if (base.docMeta === undefined) throw new Error("保存须以完整文档为基线，不能用文档摘要")
  try {
    const data = await graphqlRequest<{ saveSdocVersion: SdocFullNode }>(SAVE_VERSION_MUTATION, {
      input: {
        ref: base.uid,
        baseVersionNo: base.versionNo,
        meta: metaOf(base),
        content: body.content ?? null,
        layouts: body.layouts ?? null,
        source,
        idempotencyKey: crypto.randomUUID()
      }
    })
    return toFull(data.saveSdocVersion)
  } catch (error) {
    throw conflictOf(error) ?? error
  }
}

async function countMutation(
  mutation: string,
  field: string,
  uids: readonly string[]
): Promise<number> {
  const data = await graphqlRequest<Record<string, number>>(mutation, { refs: [...uids] })
  return data[field] ?? 0
}

export const graphqlDocResolver: DocResolver = {
  getDoc: fetchFull,
  getDocByShortCode: fetchFull,
  getDocSummary: fetchSummary,
  async listParents(uid) {
    const data = await graphqlRequest<{ sdocDoc: { parents: SdocSummaryNode[] } | null }>(
      PARENTS_QUERY,
      { ref: uid }
    )
    return (data.sdocDoc?.parents ?? []).map(toSummary)
  },
  listDocs(section, options) {
    const filter = { section: SECTION_ENUM[section], type: options?.type }
    return options?.full ? fetchFulls(filter) : fetchSummaries(filter)
  },
  async getStructure(uid) {
    const doc = await fetchFull(uid)
    if (!doc || !isOfType(doc, SDOC_TYPE_CODES.structure)) return null
    if (!isAppStructureContent(doc.content)) return null
    return {
      uid: doc.uid,
      kind: "template",
      typeName: "应用结构",
      title: doc.title,
      slots: doc.content.slots,
      regions: doc.content.regions
    }
  },
  async listModuleDefs() {
    const docs = await fetchFulls({ type: SDOC_TYPE_CODES.module })
    return docs.flatMap((doc) => toModuleDef(doc) ?? [])
  },
  async listViewDefs() {
    const docs = await fetchFulls({ type: SDOC_TYPE_CODES.view })
    return docs.flatMap((doc) => {
      const parsed = viewDefContentSchema.safeParse(doc.content)
      return parsed.success ? [parsed.data] : []
    })
  },
  async listWidgetDefs() {
    const docs = await fetchFulls({ type: SDOC_TYPE_CODES.widget })
    return docs.flatMap((doc) => (isWidgetDefContent(doc.content) ? [doc.content] : []))
  },
  async listApps(keys) {
    // 应用的 key 与入口地址在内容层，需要完整字段
    const docs = await fetchFulls({ section: SECTION_ENUM.apps })
    const apps = docs.flatMap((doc) => toApp(doc) ?? [])
    if (!keys) return apps
    return keys.flatMap((key) => apps.filter((app) => app.key === key))
  },
  async listTags() {
    const docs = await fetchSummaries({ section: SECTION_ENUM.tags })
    return countBy(docs.flatMap((doc) => doc.tags))
  },
  async getMyStats() {
    // 最近分区即本人可见的普通文档；条数取总数，分组与标签按已取回的一页统计
    const data = await graphqlRequest<{
      recent: { total: number; items: SdocSummaryNode[] }
      spaces: { total: number }
      favorites: { total: number }
      inbox: { total: number }
    }>(MY_STATS_QUERY, { first: PAGE_SIZE })
    const recent = data.recent.items.map(toSummary)
    return {
      docCount: data.recent.total,
      spaceCount: data.spaces.total,
      knowledgeCount: recent.filter((doc) => doc.kind === "knowledge").length,
      favoriteCount: data.favorites.total,
      inboxCount: data.inbox.total,
      byType: countBy(recent.map((doc) => doc.type?.title ?? doc.typeName ?? "文档")),
      topTags: countBy(recent.flatMap((doc) => doc.tags)),
      recent: recent.slice(0, 5),
      learning: SDOC_SAMPLE_LEARNING
    }
  },
  async markDocOpened(ref) {
    const data = await graphqlRequest<{ markSdocDocOpened: boolean }>(MARK_OPENED_MUTATION, {
      ref
    })
    return data.markSdocDocOpened
  },
  async copyDoc(ref, title) {
    const data = await graphqlRequest<{ copySdocDoc: SdocFullNode }>(COPY_DOC_MUTATION, {
      ref,
      title: title ?? null
    })
    return toFull(data.copySdocDoc)
  },
  saveDocSource(base, source) {
    // 源码形状不对时同步抛出，转为 reject
    return Promise.resolve().then(() => saveVersion(base, splitSource(base, source), "SOURCE"))
  },
  updateDocContent(base, content) {
    return saveVersion(base, { content, layouts: base.layouts }, "EDIT")
  },
  async createDocs(docs, source) {
    if (docs.length === 0) return []
    const data = await graphqlRequest<{ createSdocDocs: SdocFullNode[] }>(CREATE_DOCS_MUTATION, {
      inputs: docs.map((doc) => ({
        uid: doc.uid,
        kind: doc.kind,
        typeName: doc.typeName ?? null,
        meta: metaOf(doc),
        content: doc.content ?? null,
        layouts: doc.layouts ?? null,
        derivedFrom: doc.meta?.template ?? null,
        source
      }))
    })
    return data.createSdocDocs.map(toFull)
  },
  trashDocs: (uids) => countMutation(TRASH_DOCS_MUTATION, "trashSdocDocs", uids),
  restoreDocs: (uids) => countMutation(RESTORE_DOCS_MUTATION, "restoreSdocDocs", uids),
  purgeDocs: (uids) => countMutation(DELETE_DOCS_MUTATION, "deleteSdocDocs", uids),
  async setUserState(ref, state) {
    const data = await graphqlRequest<{ setSdocDocUserState: SdocSummaryNode }>(
      SET_USER_STATE_MUTATION,
      { ref, favorite: state.favorite ?? null, inInbox: state.inInbox ?? null }
    )
    return toSummary(data.setSdocDocUserState)
  },
  async listVersions(uid, options) {
    const data = await graphqlRequest<{
      sdocVersions: { total: number; items: SdocVersionNode[] }
    }>(VERSIONS_QUERY, {
      ref: uid,
      first: options?.first ?? VERSION_PAGE_SIZE,
      offset: options?.offset ?? 0
    })
    return {
      items: data.sdocVersions.items.map(toVersionSummary),
      total: data.sdocVersions.total
    }
  },
  async getVersionDoc(uid, versionNo) {
    const data = await graphqlRequest<{ sdocVersion: { doc: unknown } | null }>(VERSION_DOC_QUERY, {
      ref: uid,
      versionNo
    })
    const doc = data.sdocVersion?.doc
    return isRecord(doc) ? doc : null
  },
  async submitImport(request) {
    const data = await graphqlRequest<{ submitSdocImport: SdocJobNode }>(SUBMIT_IMPORT_MUTATION, {
      input: {
        target: request.target ?? null,
        typeName: request.typeName ?? null,
        fileIds: request.fileIds,
        title: request.title ?? null,
        position: request.position ?? null,
        ratio: request.ratio ?? null,
        next: request.next?.length ? request.next : null,
        course: request.course ?? null,
        autoApprove: request.autoApprove ?? null,
        idempotencyKey: request.idempotencyKey
      }
    })
    return toJob(data.submitSdocImport)
  },
  async submitMedia(request) {
    const data = await graphqlRequest<{ submitSdocMedia: SdocJobNode }>(SUBMIT_MEDIA_MUTATION, {
      input: {
        kind: request.kind,
        target: request.target,
        pages: request.pages?.length ? request.pages : null,
        force: request.force ?? null,
        voice: request.voice ?? null,
        rate: request.rate ?? null,
        digitalHumanId: request.digitalHumanId ?? null,
        instruction: request.instruction?.trim() || null,
        next: request.next?.length ? request.next : null,
        autoApprove: request.autoApprove ?? null,
        reviewedOnly: request.reviewedOnly ?? null,
        idempotencyKey: request.idempotencyKey
      }
    })
    return toJob(data.submitSdocMedia)
  },
  async estimateCourse(target, pages, reviewedOnly) {
    const data = await graphqlRequest<{ estimateSdocCourse: SdocCourseEstimate }>(
      ESTIMATE_COURSE_QUERY,
      // reviewedOnly 未给时不传，后端按默认 true（只计审核通过的页）
      { target, pages: pages?.length ? pages : null, reviewedOnly }
    )
    return data.estimateSdocCourse
  },
  async submitExport(request) {
    const data = await graphqlRequest<{ submitSdocExport: SdocJobNode }>(SUBMIT_EXPORT_MUTATION, {
      input: {
        target: request.target,
        burnSubtitles: request.burnSubtitles ?? true,
        avatar: request.avatar ?? true,
        resolution: request.resolution ?? "1080p",
        idempotencyKey: request.idempotencyKey
      }
    })
    return toJob(data.submitSdocExport)
  },
  async retryJob(uid) {
    const data = await graphqlRequest<{ retrySdocJob: SdocJobNode }>(RETRY_JOB_MUTATION, { uid })
    return toJob(data.retrySdocJob)
  },
  async cancelJob(uid) {
    const data = await graphqlRequest<{ cancelSdocJob: SdocJobNode }>(CANCEL_JOB_MUTATION, { uid })
    return toJob(data.cancelSdocJob)
  },
  async getJob(uid) {
    const data = await graphqlRequest<{ sdocJob: SdocJobNode | null }>(JOB_QUERY, { uid })
    return data.sdocJob ? toJob(data.sdocJob) : null
  },
  async listJobs(options) {
    const data = await graphqlRequest<{ sdocJobs: SdocJobNode[] }>(JOBS_QUERY, {
      kinds: options?.kinds ?? null,
      active: options?.active ?? false,
      first: options?.first ?? 20
    })
    return data.sdocJobs.map(toJob)
  },
  async listDocVideos(target) {
    const data = await graphqlRequest<{ sdocDocVideos: SdocDocVideoNode[] }>(DOC_VIDEOS_QUERY, {
      target
    })
    return data.sdocDocVideos.map(toDocVideo)
  },
  async getDocSeries(target) {
    const data = await graphqlRequest<{ sdocDocSeries: SdocDocSeriesNode }>(DOC_SERIES_QUERY, {
      target
    })
    return toDocSeries(data.sdocDocSeries)
  }
}
