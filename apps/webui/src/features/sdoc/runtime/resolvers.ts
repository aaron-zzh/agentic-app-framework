/**
 * 文档解析与资源解析接口：外壳向各模块提供，模块不直接读数据源。
 * 文档解析由 GraphQL 实现（graphql-doc-resolver.ts，读写都经后端）；素材解析仍为本地实现（localAssetResolver）。
 *
 * @author AaronZZH & Kiro
 */

import { buildApiUrl } from "@/lib/api/config"
import { backendClient } from "@/lib/api/rest/backend-client"
import type { SdocApp, SdocDocSummary, SdocMyStats } from "../data/fixtures"
import { localAssets } from "../data/local-assets"
import { sdocMedia } from "../media"
import type { ViewDefContent } from "./content-schemas"
import type { AppStructureDoc, ModuleDefDoc, SdocListSection, WidgetDefContent } from "./structure"

/** 新建文档的版本来源：EDIT 编辑新建、IMPORT 导入、TEMPLATE 套用模板 */
export type SdocCreateSource = "EDIT" | "IMPORT" | "TEMPLATE"

/** 保存冲突：文档已有更新的版本（后端 CONFLICT），message 为后端说明；需刷新后再改，不自动覆盖 */
export class SdocConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SdocConflictError"
  }
}

/** 版本来源：内置、编辑、源码、导入、模板、副本 */
export type SdocVersionSource = "BUILTIN" | "EDIT" | "SOURCE" | "IMPORT" | "TEMPLATE" | "COPY"

/** 版本作者类型：用户或系统 */
export type SdocVersionAuthorType = "USER" | "SYSTEM"

/** 版本列表中的一项：不含版本内容（doc 较重，按版本单独读取，见 getVersionDoc） */
export interface SdocVersionSummary {
  versionNo: number
  /** 是否为文档的当前版本 */
  current: boolean
  source: SdocVersionSource
  authorType: SdocVersionAuthorType
  /** 作者用户 ID；系统写入时为空 */
  authorId?: string
  createdAt: string
}

/** 版本列表的一页：新版本在前 */
export interface SdocVersionPage {
  items: SdocVersionSummary[]
  total: number
}

/** 异步任务种类：导入、课件大纲、起草讲稿、配音、数字人、导出视频、AI 解读本页（AAF-145 #14506） */
export type SdocJobKind =
  | "IMPORT"
  | "OUTLINE"
  | "TRANSCRIPT"
  | "NARRATION"
  | "AVATAR"
  | "EXPORT"
  | "INSIGHT"

/** 异步任务状态：排队、处理中、成功、失败、已取消 */
export type SdocJobStatus = "PENDING" | "RUNNING" | "SUCCEEDED" | "FAILED" | "CANCELLED"

/** 智能文档异步任务（后端 SdocJob）；只属于本人 */
export interface SdocJob {
  uid: string
  kind: SdocJobKind
  status: SdocJobStatus
  /** 进度 0～100 */
  progress: number
  /** 当前步骤，如「读取 课件.pdf 第 3/20 页」 */
  step?: string
  /** 按种类的输入；导入为 {mode, typeName | target, title, position, ratio, files[{fileId, name, format}]} */
  input: Record<string, unknown>
  /** 结果或追加的文档（摘要）；新建尚未成功或无权读取时为空 */
  targetDoc?: SdocDocSummary
  /** 报告；导入为 {warnings, files[{name, format, pages, textlessPages}]} */
  /** 按种类的结果（如导出的 fileId、url、durationMs）；未结束时为空 */
  result?: Record<string, unknown>
  report?: Record<string, unknown>
  /** 失败原因（中文） */
  failureMessage?: string
  createdAt: string
  updatedAt: string
}

/** 舞台比例：standard 为 16:9 或 9:16，pdf 跟随 PDF 页面 */
export type SdocImportRatio = "standard" | "pdf"

/** 提交导入（后端 SdocImportInput）：target 与 typeName 二选一 */
export interface SdocImportRequest {
  /** 追加目标的 uid 或短码 */
  target?: string
  /** 新建的业务类型名（如「演示」「文档」） */
  typeName?: string
  /** 平台文件 ID，按合并顺序 */
  fileIds: string[]
  /** 新建的标题；为空时后端取第一个文件名 */
  title?: string
  /** 追加位置：演示插在第几页之后（0 为最前）；为空时在末尾 */
  position?: number
  ratio?: SdocImportRatio
  /** 导入成功后依次自动提交的任务（AAF-144）：逐步审核为 ["OUTLINE"]，一键生成为 ["OUTLINE", "TRANSCRIPT"]（见 import/import-chain.ts）；仅演示可用 */
  next?: SdocMediaKind[]
  /** 一键生成（#14419）：大纲自动确认、无风险且不超时的讲稿页自动通过；串联不得含配音、数字人 */
  autoApprove?: boolean
  /** 课程设定（AAF-144 #14414）：只用于新建演示，写入内容根 data.course；追加时后端忽略 */
  course?: SdocCourseSettingsInput
  /** 幂等键：每次提交新生成，同一键重复提交返回同一任务 */
  idempotencyKey: string
}

/** 课程设定（后端 SdocCourseSettingsInput）：空值不传；后端去空白、截断并限定范围 */
export interface SdocCourseSettingsInput {
  /** 受众，如「初中生」 */
  audience?: string
  /** 单页目标时长（秒）10～600；不填按 40 */
  pageSeconds?: number
  /** 风格，如「轻松口语」 */
  style?: string
  /** 讲解数字人 ID；串联数字人一步时必填 */
  digitalHumanId?: string
  /** 配音音色 */
  voice?: string
  /** 配音语速 0.5～2.0 */
  rate?: number
  /** 其他要求，至多 500 字 */
  instruction?: string
  /** 生成数字人（12-20，按需、默认关闭） */
  avatarEnabled?: boolean
}

/** 演示的媒体任务种类：课件大纲（#14415）、起草讲稿、配音、数字人口型视频（AAF-144）、AI 解读本页（AAF-145 #14506，须指定页） */
export type SdocMediaKind = Exclude<SdocJobKind, "IMPORT" | "EXPORT">

/** 可串联的后续任务：媒体任务与导出（#14419，导出只能在最后）；AI 解读不能串联 */
export type SdocChainKind = Exclude<SdocJobKind, "IMPORT" | "INSIGHT">

/** 「生成视频」扣费前预估（后端 SdocCourseEstimate，#14419）；配音逐句、数字人按段计价，与实际结算同源 */
export interface SdocCourseEstimate {
  /** 计入的页数（审核通过且有讲稿） */
  pages: number
  /** 配音总时长（秒） */
  narrationSeconds: number
  /** 需生成数字人的时长（秒） */
  avatarSeconds: number
  /** 预计积分（配音 + 数字人） */
  credits: number
}

/** 导出视频的分辨率 */
export type SdocExportResolution = "1080p" | "720p"

/** 提交导出讲解视频（后端 SdocExportInput，AAF-144 #14407） */
export interface SdocExportRequest {
  /** 演示的 uid 或短码 */
  target: string
  /** 把字幕烧录进画面；默认 true */
  burnSubtitles?: boolean
  /** 叠加数字人视频；默认 true */
  avatar?: boolean
  /** 默认 1080p */
  resolution?: SdocExportResolution
  /** 幂等键：每次提交新生成 */
  idempotencyKey: string
}

/**
 * 导出任务成功后的结果视频：平台文件 ID、可选的直接地址、时长与可选的字幕文件。
 * 后端 SdocJob 暂无 result 字段，前端从 report.result、report 或 input.result 中解析（见 exportResultOf）。
 */
export interface SdocExportResult {
  fileId: string
  url?: string
  durationMs?: number
  subtitleFileId?: string
  /** 导出时演示的版本号；与当前版本不同说明演示已修改，视频不是最新 */
  versionNo?: number
}

/** 平台文件 ID：后端可能给字符串或数字 */
function fileIdOf(value: unknown): string | undefined {
  if (typeof value === "string" && value) return value
  if (typeof value === "number" && Number.isFinite(value)) return String(value)
  return undefined
}

/**
 * 导出任务的结果视频；不是导出任务、未成功或取不到文件 ID 与地址时为 null。
 * 取自任务结果 result（后端导出成功时写入 fileId、url、durationMs、subtitleFileId）。
 */
export function exportResultOf(job: SdocJob): SdocExportResult | null {
  if (job.kind !== "EXPORT" || job.status !== "SUCCEEDED") return null
  const result = job.result
  if (!result) return null
  const fileId = fileIdOf(result.fileId)
  const url = typeof result.url === "string" && result.url ? result.url : undefined
  if (!fileId && !url) return null
  return {
    fileId: fileId ?? "",
    url,
    durationMs: typeof result.durationMs === "number" ? result.durationMs : undefined,
    subtitleFileId: fileIdOf(result.subtitleFileId),
    versionNo: typeof result.versionNo === "number" ? result.versionNo : undefined
  }
}

/** 提交演示的讲稿、配音或数字人任务（后端 SdocMediaInput） */
export interface SdocMediaRequest {
  kind: SdocMediaKind
  /** 演示的 uid 或短码 */
  target: string
  /** 页序（从 0 起，按分页视图）；为空时全部页 */
  pages?: number[]
  /** 忽略哈希强制重做（讲稿含手动改过的页） */
  force?: boolean
  /** 配音音色；为空时后端用默认音色 */
  voice?: string
  /** 配音语速 0.5～2.0 */
  rate?: number
  /** 数字人 ID（AVATAR 必填；TRANSCRIPT 可选，用其关联的助理写讲稿，为空时用本人默认助理） */
  digitalHumanId?: string
  /** 讲稿或大纲的附加要求（TRANSCRIPT、OUTLINE，最多 500 字） */
  instruction?: string
  /** 成功后依次自动提交的任务；EXPORT 只能在最后（生成视频开启数字人时为 ["AVATAR", "EXPORT"]，否则为 ["EXPORT"]） */
  next?: SdocChainKind[]
  /** 一键生成（#14419，仅 OUTLINE、TRANSCRIPT）：大纲自动确认、无风险且不超时的页自动通过 */
  autoApprove?: boolean
  /** 只处理审核通过的页（审核台「生成视频」，12-20 修订；仅 NARRATION、AVATAR，随串联传递）；单页手动操作不带 */
  reviewedOnly?: boolean
  /** 幂等键：每次提交新生成 */
  idempotencyKey: string
}

/** 讲稿附加要求的最大字数（与后端 SdocMediaInput.instruction 一致） */
export const TRANSCRIPT_INSTRUCTION_MAX = 500

/** 文档视频的来源：内容中的视频单元、演示导出的成片（AAF-148） */
export type SdocDocVideoSource = "content" | "export"

/** 导出成片中一页的起点：页序（从 0 起）与在视频中的开始时间 */
export interface SdocVideoPage {
  index: number
  startMs: number
}

/** 文档里的一个视频（后端 sdocDocVideos，按播放顺序，导出成片新的在前） */
export interface SdocDocVideo {
  source: SdocDocVideoSource
  /** 内容中的视频单元 ID（source 为 content 时） */
  unitId?: string
  /** 平台文件 ID；有时经鉴权取 blob 播放 */
  fileId?: string
  /** 地址；平台文件的受控地址同样要鉴权 */
  url: string
  title: string
  durationMs?: number
  /** 导出时文档的版本号（source 为 export 时） */
  versionNo?: number
  /** 是否对应文档当前版本；导出后文档又改过时为 false（不是最新） */
  current: boolean
  /** 导出成片每页的起点，用于章节刻度 */
  pages?: SdocVideoPage[]
}

/** 系列：所在课程或文件夹 */
export interface SdocDocSeriesContainer {
  uid: string
  title: string
  typeName: string
}

/** 系列中的一份文档 */
export interface SdocDocSeriesItem {
  uid: string
  title: string
  typeName: string
  /** 是否有可播放的视频；没有的在目录中置灰、连播时跳过 */
  hasVideo: boolean
  /** 是否为所查的文档本身 */
  current: boolean
}

/** 文档所在系列（后端 sdocDocSeries）：条目按包含顺序，无权读取的文档不返回；不在任何系列中时 container 为 null */
export interface SdocDocSeries {
  container: SdocDocSeriesContainer | null
  items: SdocDocSeriesItem[]
}

/** 列出任务的筛选 */
export interface ListJobsOptions {
  /** 为空时不限种类 */
  kinds?: SdocJobKind[]
  /** 只列排队与处理中的 */
  active?: boolean
  /** 条数，默认 20、至多 100 */
  first?: number
}

/** 列表的附加筛选 */
export interface ListDocsOptions {
  /** 类型短码（含子类型），如 t-presentation，见 doc-types.ts 的 SDOC_TYPE_CODES */
  type?: string
  /** 条目需要内容层、视图层或 views 时为 true（取完整字段，较重）；默认只取摘要 */
  full?: boolean
}

/**
 * 按 uid 取文档；内置模板、模块定义、导航、目录与应用也经此解析。
 * 「完整」读取带内容层、视图层、元数据与 views；「摘要」只带文档头、投影层摘要与类型判断字段，
 * content、layouts、contains、meta、defaultView、spaceUid 为 undefined，views 为空数组。
 * 读取都不记「打开」，画板真正显示文档时调 markDocOpened。
 */
export interface DocResolver {
  /** 按 uid 取完整文档 */
  getDoc(uid: string): Promise<SdocDocSummary | null>
  /** 按短码取完整文档：地址栏 /sdoc/{短码} 打开文档时用 */
  getDocByShortCode(code: string): Promise<SdocDocSummary | null>
  /** 按 uid 或短码取文档摘要：导航项、子文档行等只显示标题、摘要与图标处用 */
  getDocSummary(ref: string): Promise<SdocDocSummary | null>
  /** 包含该文档的父文档（包含关系反查），摘要 */
  listParents(uid: string): Promise<SdocDocSummary[]>
  /** 分区内的文档，默认摘要；options.full 时取完整文档 */
  listDocs(section: SdocListSection, options?: ListDocsOptions): Promise<SdocDocSummary[]>
  getStructure(uid: string): Promise<AppStructureDoc | null>
  /** 全部模块定义，使用方按模块键查找 */
  listModuleDefs(): Promise<ModuleDefDoc[]>
  /** 全部视图定义（类型「视图」的内容层），使用方按视图种类键查找 */
  listViewDefs(): Promise<ViewDefContent[]>
  /** 全部组件定义（内容层），渲染组件树时按键查找由 DSL 定义的组件 */
  listWidgetDefs(): Promise<WidgetDefContent[]>
  /** 应用文档派生的应用清单；传 keys 时按其顺序返回 */
  listApps(keys?: string[]): Promise<SdocApp[]>
  /** 未删除文档用到的标签及使用次数，按次数降序 */
  listTags(): Promise<{ name: string; count: number }[]>
  /** 当前用户的个人统计（「我的」应用） */
  getMyStats(): Promise<SdocMyStats>
  /** 记本人打开了这份文档（供「最近」分区排序）；无权读取时为 false */
  markDocOpened(ref: string): Promise<boolean>
  /**
   * 复制为本人的私有文档（只本人可见、可改），返回新文档（完整）；title 为空时为「原标题（副本）」。
   * 定义文档（组件、模块、视图、插件、应用）与垃圾箱中的文档不能复制，后端拒绝时 reject，带后端说明
   */
  copyDoc(ref: string, title?: string): Promise<SdocDocSummary>
  /**
   * 保存文档源码（内容层，有视图层时为 { content, layouts }，见 docSource），返回保存后的文档（完整）。
   * base 为修改所基于的完整文档：元数据整份沿用，版本号作基线；基线不是当前版本时 reject SdocConflictError。
   * 只有所有者能保存本人的非内置文档，后端拒绝时 reject，带后端说明
   */
  saveDocSource(base: SdocDocSummary, source: unknown): Promise<SdocDocSummary>
  /** 改文档的内容层（如演示页的讲稿），视图层与元数据沿用 base；基线与权限同 saveDocSource */
  updateDocContent(base: SdocDocSummary, content: unknown): Promise<SdocDocSummary>
  /**
   * 新建本人私有文档（uid 由前端生成，短码由后端生成，传入的短码忽略），返回新文档（完整）；整批成功或整批失败。
   * source 为版本来源；meta.template 有值时记为派生来源
   */
  createDocs(docs: SdocDocSummary[], source: SdocCreateSource): Promise<SdocDocSummary[]>
  /** 移入垃圾箱（只允许所有者，内置文档拒绝），返回实际改变的份数 */
  trashDocs(uids: readonly string[]): Promise<number>
  /** 从垃圾箱恢复，返回实际改变的份数 */
  restoreDocs(uids: readonly string[]): Promise<number>
  /** 彻底删除：只能删除垃圾箱中的文档，返回份数 */
  purgeDocs(uids: readonly string[]): Promise<number>
  /** 设置本人的收藏、收集箱状态（不给的项不变；任何可读文档都可设置），返回文档摘要 */
  setUserState(
    ref: string,
    state: { favorite?: boolean; inInbox?: boolean }
  ): Promise<SdocDocSummary>
  /** 文档的版本列表（新版本在前，不含版本内容）；无权读取或文档不存在时为空页 */
  listVersions(uid: string, options?: { first?: number; offset?: number }): Promise<SdocVersionPage>
  /**
   * 某个版本的整份文档（与完整文档快照同形：身份、元数据、content、layouts），由后端按版本拼装；
   * 无权读取或版本不存在时为 null
   */
  getVersionDoc(uid: string, versionNo: number): Promise<Record<string, unknown> | null>
  /**
   * 提交导入任务：平台文件由后端异步解析、组装并保存版本，返回任务；
   * 进度与结果经事件 sdoc.job.* 通知。参数不合法或无权追加时 reject，带后端说明
   */
  submitImport(request: SdocImportRequest): Promise<SdocJob>
  /**
   * 提交演示的讲稿、配音或数字人任务（AAF-144）：后端异步处理，结果保存为新版本，只改配音单元；
   * 进度与结果同样经事件 sdoc.job.* 通知。参数不合法或无权修改时 reject，带后端说明
   */
  submitMedia(request: SdocMediaRequest): Promise<SdocJob>
  /**
   * 扣费前预估（#14419）：所给页（为空时全部页）配音与数字人的预计时长与积分；
   * reviewedOnly 缺省为 true（「生成视频」，只计审核通过且有讲稿的页）；false 时不按审核筛选（剪辑「更新配音与数字人」，AAF-145）。
   * 须为本人可修改的演示，否则 reject，带后端说明
   */
  estimateCourse(
    target: string,
    pages?: number[],
    reviewedOnly?: boolean
  ): Promise<SdocCourseEstimate>
  /**
   * 提交导出讲解视频任务（AAF-144 #14407）：后端逐帧渲染分页画面、混入配音、按选项烧录字幕与叠加数字人，
   * 合成 MP4 存为平台文件；不改文档。进度与结果经事件 sdoc.job.* 通知，结果见 exportResultOf
   */
  submitExport(request: SdocExportRequest): Promise<SdocJob>
  /** 重试失败或已取消的任务 */
  retryJob(uid: string): Promise<SdocJob>
  /** 取消排队或处理中的任务 */
  cancelJob(uid: string): Promise<SdocJob>
  /** 本人的一个任务；不存在或不是本人的为 null */
  getJob(uid: string): Promise<SdocJob | null>
  /** 本人最近的任务，新的在前 */
  listJobs(options?: ListJobsOptions): Promise<SdocJob[]>
  /** 文档里的视频（AAF-148）：内容中的视频单元与导出成片，按播放顺序；无权读取时为空 */
  listDocVideos(target: string): Promise<SdocDocVideo[]>
  /** 文档所在系列（AAF-148）：所在课程或文件夹及其中的文档，按包含顺序 */
  getDocSeries(target: string): Promise<SdocDocSeries>
}

/**
 * 素材解析：CDN、签名地址等同步解析；按素材引用（AssetRef）异步取地址：
 * static 为站点静态文件，local 为浏览器本地素材，sys.file 为平台文件（受控访问地址 /system/files/{id}/content）。
 * 平台文件要鉴权，pdf.js、img、video 直接请求不带令牌会 401，因此经认证客户端取 blob 后给 objectURL（按文件 ID 缓存）。
 * 后端素材存储接入后，load 改为按平台文件 ID 取签名地址，save 与 remove 改为平台文件，只替换实现。
 */
export interface AssetResolver {
  resolve(path: string): string
  /** 取可直接显示的地址；素材不存在时为 null */
  load(ref: { source: string; id: string }): Promise<string | null>
  /** 保存二进制素材到本地，返回本地素材 ID；传 id 时按该 ID 保存 */
  save(blob: Blob, id?: string): Promise<string>
  remove(ids: readonly string[]): Promise<void>
}

/** 平台文件 objectURL 缓存：同一文件在播放器、缩略图、导出结果间共用，失败的不缓存 */
const platformFileUrls = new Map<string, Promise<string | null>>()

function platformFileUrl(id: string): Promise<string | null> {
  const cached = platformFileUrls.get(id)
  if (cached) return cached
  const pending = backendClient
    .get<Blob>(buildApiUrl(`/system/files/${encodeURIComponent(id)}/content`), {
      responseType: "blob",
      showError: false
    })
    .then((response) => URL.createObjectURL(response.data))
    .catch(() => {
      platformFileUrls.delete(id)
      return null
    })
  platformFileUrls.set(id, pending)
  return pending
}

export const localAssetResolver: AssetResolver = {
  resolve: sdocMedia,
  async load(ref) {
    switch (ref.source) {
      case "static":
        return sdocMedia(ref.id)
      case "local":
        return localAssets.url(ref.id)
      case "sys.file":
        return platformFileUrl(ref.id)
      case "url":
        return ref.id
      default:
        return null
    }
  },
  save: (blob, id) => localAssets.save(blob, id),
  remove: (ids) => localAssets.remove(ids)
}
