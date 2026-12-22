/**
 * 智能文档查询：经外壳提供的 DocResolver 读取（GraphQL 实现，见 runtime/graphql-doc-resolver.ts）。
 * 单篇文档分两种查询键：完整文档（useSdocDoc，含内容层、视图层与 views）与摘要（useSdocDocSummary，只有标题、摘要、图标、类型等），
 * 互不覆盖；只显示标题与图标处用摘要。同一轮渲染内的单篇读取由解析器合并为一次请求。
 * 模块定义、视图定义各读一次全量列表，按键用 select 取出。
 * 读取不记「打开」；画板显示文档时调 useMarkSdocDocOpened。
 * 保鲜时间按类别统一定义（见下方 DEFINITION_CACHE / USER_CACHE / DOC_CACHE）；画板菜单「刷新」用 useRefreshSdocDoc。
 * 版本历史：useSdocVersions 分页列版本（不含内容），useSdocVersionDoc 读单个版本的整份文档（版本不可变，不过期）。
 * 写入：保存类修改（useSaveSdocDocSource、useUpdateSdocDocContent）以完整文档缓存为基线，成功后写回返回的文档并只失效
 * 该文档相关的查询（含版本列表）、各分区列表与定义查询（定义类文档）；冲突时提示刷新，不自动覆盖。新建、垃圾箱、收藏与收集箱各有 hook。
 * 异步任务：useSdocJobs 列本人任务，提交导入、媒体、导出视频、重试、取消各有 hook；任务事件 sdoc.job.* 由 useSdocJobEvents 合进缓存。
 * 视频视图（AAF-148）：useSdocDocVideos / useSdocDocVideosOf 取文档里的视频，useSdocDocSeries 取所在系列。
 *
 * @example
 * const { data: docs } = useSdocDocs({ section: "recent" })
 * const { data: decks } = useSdocDocs({ section: "recent", type: SDOC_TYPE_CODES.presentation, full: true })
 * const { data: doc } = useSdocDoc(uid)
 * const { data: entry } = useSdocDocSummary(uid)
 * const save = useSaveSdocDocSource()
 * save.mutate({ uid, source })
 * const create = useCreateSdocDocs()
 * await create.mutateAsync({ docs: [draft], source: "IMPORT" })
 * const trash = useTrashSdocDocs()
 * trash.mutate([doc])
 * const userState = useSetSdocDocUserState()
 * userState.mutate({ doc, favorite: true })
 * const copy = useCopySdocDoc()
 * copy.mutate({ ref: doc.uid })
 * const refresh = useRefreshSdocDoc()
 * void refresh(doc)
 *
 * @author AaronZZH & Kiro
 */

import {
  type QueryClient,
  type QueryKey,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient
} from "@tanstack/react-query"
import { useCallback } from "react"
import { toast } from "sonner"
import { useEventSubscription } from "@/lib/realtime/use-event-subscription"
import { isOfType, SDOC_TYPE_CODES } from "../runtime/doc-types"
import {
  type DocResolver,
  SdocConflictError,
  type SdocCreateSource,
  type SdocExportRequest,
  type SdocImportRequest,
  type SdocJob,
  type SdocJobKind,
  type SdocJobStatus,
  type SdocMediaRequest
} from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import type { SdocListSection } from "../runtime/structure"
import { COCKPIT_STRUCTURE_UID } from "./cockpit"
import type { SdocDocSummary } from "./fixtures"

/*
 * 保鲜时间按类别（见 docs/design/sdoc/document-tech.md「前端缓存」），只在这里定义：
 * - 定义类（模块、视图、组件定义列表，应用结构，应用列表）会话内不过期，也不被回收，只在明确失效时重取；
 * - 用户文档与列表保鲜较短，切回窗口时重取（全局默认 refetchOnWindowFocus 为 false，这里显式打开）；
 * - 单篇文档与摘要取回前不知类别，按取回的数据定：内置文档同定义类，其余同用户文档。
 */

/** 定义类查询：会话内不过期、不回收 */
const DEFINITION_CACHE = { staleTime: Number.POSITIVE_INFINITY, gcTime: Number.POSITIVE_INFINITY }

/** 用户文档的保鲜时间 */
const USER_STALE_MS = 30_000

/** 用户文档与列表：保鲜较短，切回窗口时重取 */
const USER_CACHE = { staleTime: USER_STALE_MS, refetchOnWindowFocus: true }

/** 单篇文档与摘要的保鲜时间：内置文档会话内不过期，其余（含未找到）按用户文档 */
function docStaleTime(query: { state: { data: SdocDocSummary | null | undefined } }): number {
  return query.state.data?.builtin ? Number.POSITIVE_INFINITY : USER_STALE_MS
}

/** 单篇文档与摘要：保鲜时间按取回的数据定；内置文档不过期，切回窗口也不会重取 */
const DOC_CACHE = { staleTime: docStaleTime, refetchOnWindowFocus: true }

export const sdocQueryKeys = {
  all: ["sdoc"] as const,
  /** 分区列表；按分区前缀 ["sdoc", "docs", section] 可整体失效 */
  docs: (section: SdocListSection, type?: string, full?: boolean) =>
    ["sdoc", "docs", section, type ?? "all", full ? "full" : "summary"] as const,
  /** 完整文档（按 uid） */
  doc: (uid: string) => ["sdoc", "doc", uid] as const,
  /** 文档摘要（按 uid 或短码） */
  summary: (ref: string) => ["sdoc", "summary", ref] as const,
  shortCode: (code: string) => ["sdoc", "short-code", code] as const,
  parents: (uid: string) => ["sdoc", "parents", uid] as const,
  apps: (keys?: string[]) => ["sdoc", "apps", keys ?? "all"] as const,
  structure: (uid: string) => ["sdoc", "structure", uid] as const,
  moduleDefs: () => ["sdoc", "module-defs"] as const,
  viewDefs: () => ["sdoc", "view-defs"] as const,
  widgetDefs: () => ["sdoc", "widget-defs"] as const,
  myStats: () => ["sdoc", "my-stats"] as const,
  /** 文档的版本列表（分页累加） */
  versions: (uid: string) => ["sdoc", "versions", uid] as const,
  /** 某个版本的整份文档（版本不可变） */
  version: (uid: string, versionNo: number) => ["sdoc", "version", uid, versionNo] as const,
  /** 保存类修改的 mutationKey：画板头部的保存状态按它与文档 uid 筛选 */
  save: () => ["sdoc", "save"] as const,
  /** 复制为本人文档的 mutationKey：不是对来源文档的保存，不计入保存状态 */
  copy: () => ["sdoc", "copy"] as const,
  tags: () => ["sdoc", "tags"] as const,
  /** 本人的异步任务列表；按前缀 ["sdoc", "jobs"] 可整体失效 */
  jobs: (active = false, kinds?: readonly SdocJobKind[]) =>
    ["sdoc", "jobs", active ? "active" : "recent", kinds?.join(",") ?? "all"] as const,
  /** 扣费前预估：按文档版本、页序与是否只计审核通过的页缓存，文档改了（版本号变）即重新取 */
  courseEstimate: (
    uid: string,
    versionNo: number,
    pages: readonly number[],
    reviewedOnly: boolean
  ) =>
    [
      "sdoc",
      "course-estimate",
      uid,
      versionNo,
      pages.join(","),
      reviewedOnly ? "reviewed" : "all"
    ] as const,
  /** 整页配音的波形峰值（AAF-145）：按音频素材缓存，素材不可变，永不过期 */
  waveform: (source: string, id: string) => ["sdoc", "waveform", source, id] as const,
  /** 文档里的视频（AAF-148）：保存新版本（是否最新）与导出成功后失效 */
  docVideos: (uid: string) => ["sdoc", "doc-videos", uid] as const,
  /** 文档所在系列（AAF-148） */
  docSeries: (uid: string) => ["sdoc", "doc-series", uid] as const,
  /** 视频的可播放地址（平台文件经鉴权取 blob 的 objectURL），按来源缓存，不过期 */
  videoSrc: (kind: string, id: string) => ["sdoc", "video-src", kind, id] as const
}

/**
 * 分区内的文档；传 type（类型短码，含子类型）时只列该类型。
 * 默认只取摘要；条目要读内容层、视图层或 views 时传 full。
 */
export function useSdocDocs({
  section,
  type,
  full
}: {
  section: SdocListSection
  type?: string
  full?: boolean
}) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.docs(section, type, full),
    queryFn: () => docs.listDocs(section, { type, full }),
    ...USER_CACHE
  })
}

/** 包含该文档的父文档（摘要） */
export function useSdocParents(uid: string) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.parents(uid),
    queryFn: () => docs.listParents(uid),
    ...USER_CACHE
  })
}

/** 完整文档：画板、要读内容层或视图层的地方用 */
export function useSdocDoc(uid: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.doc(uid ?? ""),
    queryFn: () => (uid ? docs.getDoc(uid) : null),
    enabled: uid !== null,
    ...DOC_CACHE
  })
}

/** 文档摘要（按 uid 或短码）：只显示标题、摘要、图标或判断类型处用；ref 为空时不查询 */
export function useSdocDocSummary(ref: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.summary(ref ?? ""),
    queryFn: () => (ref ? docs.getDocSummary(ref) : null),
    enabled: ref !== null,
    ...DOC_CACHE
  })
}

/** 按短码取完整文档；code 为空时不查询 */
export function useSdocDocByShortCode(code: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.shortCode(code ?? ""),
    queryFn: () => (code ? docs.getDocByShortCode(code) : null),
    enabled: code !== null,
    ...DOC_CACHE
  })
}

/** 内置应用；传 keys 时按结构文档中声明的顺序返回 */
export function useSdocApps(keys?: string[]) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.apps(keys),
    queryFn: () => docs.listApps(keys),
    ...DEFINITION_CACHE
  })
}

/** 数字座舱的应用结构文档 */
export function useAppStructure(uid: string = COCKPIT_STRUCTURE_UID) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.structure(uid),
    queryFn: () => docs.getStructure(uid),
    ...DEFINITION_CACHE
  })
}

/** 全部组件定义，按组件键索引 */
export function useSdocWidgetDefs() {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.widgetDefs(),
    queryFn: () => docs.listWidgetDefs(),
    select: (defs) => new Map(defs.map((def) => [def.key, def])),
    ...DEFINITION_CACHE
  })
}

/** 模块定义：全部模块定义共用一次查询，按模块键取出；没有定义时为 null */
export function useModuleDef(key: string) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.moduleDefs(),
    queryFn: () => docs.listModuleDefs(),
    select: (defs) => defs.find((def) => def.key === key) ?? null,
    ...DEFINITION_CACHE
  })
}

/** 视图种类的定义文档（内容层）：全部视图定义共用一次查询，按键取出；key 为空时不查，没有定义时为 null */
export function useViewDef(key: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.viewDefs(),
    queryFn: () => docs.listViewDefs(),
    select: (defs) => defs.find((def) => def.key === key) ?? null,
    enabled: Boolean(key),
    ...DEFINITION_CACHE
  })
}

/** 当前用户的个人统计 */
export function useSdocMyStats() {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.myStats(),
    queryFn: () => docs.getMyStats(),
    ...USER_CACHE
  })
}

/** 标签及使用次数 */
export function useSdocTags() {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.tags(),
    queryFn: () => docs.listTags(),
    ...USER_CACHE
  })
}

/** 版本列表一页的条数 */
export const SDOC_VERSION_PAGE_SIZE = 20

/**
 * 文档的版本列表（新版本在前，不含版本内容）：按页累加，「加载更多」调 fetchNextPage，已取条数达到 total 时没有下一页。
 * uid 为空时不查询；保鲜同用户文档，保存与「刷新」时失效。
 */
export function useSdocVersions(uid: string | null) {
  const { docs } = useSdocRuntime()
  return useInfiniteQuery({
    queryKey: sdocQueryKeys.versions(uid ?? ""),
    queryFn: ({ pageParam }) =>
      docs.listVersions(uid ?? "", { first: SDOC_VERSION_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((count, page) => count + page.items.length, 0)
      return lastPage.items.length > 0 && loaded < lastPage.total ? loaded : undefined
    },
    enabled: uid !== null,
    ...USER_CACHE
  })
}

/** 某个版本的整份文档：版本不可变，会话内不过期、不回收；uid 或 versionNo 为空时不查询 */
export function useSdocVersionDoc(uid: string | null, versionNo: number | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.version(uid ?? "", versionNo ?? 0),
    queryFn: () => (uid && versionNo !== null ? docs.getVersionDoc(uid, versionNo) : null),
    enabled: uid !== null && versionNo !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY
  })
}

/**
 * 文档本身的查询键：完整文档、摘要（按 uid 与短码）、按短码的完整文档、父文档与文档里的视频（版本变了，成片是否最新随之变）。
 * withDoc 为 false 时不含完整文档（保存后已用 setQueryData 写回）。
 */
function docOwnKeys(doc: SdocDocSummary, withDoc = true): QueryKey[] {
  const keys: QueryKey[] = [
    sdocQueryKeys.summary(doc.uid),
    sdocQueryKeys.summary(doc.shortCode),
    sdocQueryKeys.shortCode(doc.shortCode),
    sdocQueryKeys.parents(doc.uid),
    sdocQueryKeys.docVideos(doc.uid)
  ]
  return withDoc ? [sdocQueryKeys.doc(doc.uid), ...keys] : keys
}

/** 文档是定义类时对应的定义查询（模块、视图、组件定义列表，应用结构，应用列表） */
function definitionKeys(doc: SdocDocSummary): QueryKey[] {
  const keys: QueryKey[] = []
  if (isOfType(doc, SDOC_TYPE_CODES.module)) keys.push(sdocQueryKeys.moduleDefs())
  if (isOfType(doc, SDOC_TYPE_CODES.view)) keys.push(sdocQueryKeys.viewDefs())
  if (isOfType(doc, SDOC_TYPE_CODES.widget)) keys.push(sdocQueryKeys.widgetDefs())
  if (isOfType(doc, SDOC_TYPE_CODES.structure)) keys.push(sdocQueryKeys.structure(doc.uid))
  // 应用列表的键带 keys 参数，按前缀整体重取
  if (isOfType(doc, SDOC_TYPE_CODES.app)) keys.push(["sdoc", "apps"])
  return keys
}

/** 各分区列表（前缀 ["sdoc", "docs"]） */
const LIST_KEY: QueryKey = ["sdoc", "docs"]

function invalidateAll(queryClient: QueryClient, keys: QueryKey[]) {
  return Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

/**
 * 刷新一篇文档（画板菜单「刷新」，调试与推送中断时的兜底）：重取该文档的完整文档、摘要（按 uid 与短码）、
 * 按短码的完整文档、父文档与版本列表，以及其类型文档；文档本身是定义类时一并重取对应的定义查询。
 */
export function useRefreshSdocDoc() {
  const queryClient = useQueryClient()
  return useCallback(
    (doc: SdocDocSummary) => {
      const keys: QueryKey[] = [...docOwnKeys(doc), sdocQueryKeys.versions(doc.uid)]
      if (doc.type) {
        keys.push(
          sdocQueryKeys.doc(doc.type.uid),
          sdocQueryKeys.summary(doc.type.uid),
          sdocQueryKeys.summary(doc.type.shortCode)
        )
      }
      return invalidateAll(queryClient, [...keys, ...definitionKeys(doc)])
    },
    [queryClient]
  )
}

/**
 * 记本人打开了文档：画板真正显示文档时调用（导航、预览、摘要读取不调）。成功后失效「最近」分区的列表。
 */
export function useMarkSdocDocOpened() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (ref: string) => docs.markDocOpened(ref),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["sdoc", "docs", "recent"] })
  })
}

/**
 * 复制为本人的私有文档：成功后把返回的新文档写入其完整文档缓存（画板打开时不再请求），
 * 并失效各分区列表、个人统计与标签。mutationKey 用独立的 copy()：复制不改来源文档，不进画板的保存状态。
 */
export function useCopySdocDoc() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: sdocQueryKeys.copy(),
    mutationFn: ({ ref, title }: { ref: string; title?: string }) => docs.copyDoc(ref, title),
    onSuccess: (copy) => {
      queryClient.setQueryData(sdocQueryKeys.doc(copy.uid), copy)
      void queryClient.invalidateQueries({ queryKey: ["sdoc", "docs"] })
      void queryClient.invalidateQueries({ queryKey: sdocQueryKeys.myStats() })
      void queryClient.invalidateQueries({ queryKey: sdocQueryKeys.tags() })
    }
  })
}

/**
 * 保存类修改的基线：该文档的完整文档缓存（即画板正在显示、用户据以修改的版本）；未缓存时读取一次。
 * 修改发起时立即读取，基线就是用户看到的版本；版本已更新时后端返回冲突。
 */
async function baseDocOf(
  queryClient: QueryClient,
  docs: DocResolver,
  uid: string
): Promise<SdocDocSummary> {
  const base = await queryClient.ensureQueryData({
    queryKey: sdocQueryKeys.doc(uid),
    queryFn: () => docs.getDoc(uid)
  })
  if (!base) throw new Error("文档不存在或无权读取")
  return base
}

/**
 * 保存类修改的缓存处理：成功后把返回的文档写入完整文档缓存，失效其摘要、按短码的读取、父文档、版本列表、各分区列表，
 * 定义类文档连同定义查询；保存冲突时提示后端说明并给出「刷新」（重取该文档），不自动覆盖。
 */
function useSaveCallbacks() {
  const queryClient = useQueryClient()
  const refresh = useRefreshSdocDoc()
  return {
    onSuccess: (saved: SdocDocSummary) => {
      queryClient.setQueryData(sdocQueryKeys.doc(saved.uid), saved)
      void invalidateAll(queryClient, [
        ...docOwnKeys(saved, false),
        sdocQueryKeys.versions(saved.uid),
        LIST_KEY,
        ...definitionKeys(saved)
      ])
    },
    onError: (error: Error, { uid }: { uid: string }) => {
      if (!(error instanceof SdocConflictError)) return
      toast.error("保存冲突", {
        description: error.message,
        action: {
          label: "刷新",
          onClick: () => {
            const cached = queryClient.getQueryData<SdocDocSummary | null>(sdocQueryKeys.doc(uid))
            if (cached) void refresh(cached)
            else void queryClient.invalidateQueries({ queryKey: sdocQueryKeys.doc(uid) })
          }
        }
      })
    }
  }
}

/**
 * 保存文档源码（「源码」视图；内容层，有视图层时连同视图层），版本来源 SOURCE。
 * 只能保存本人的非内置文档；内置文档只读，需先创建副本。缓存处理见 useSaveCallbacks。
 */
export function useSaveSdocDocSource() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  const callbacks = useSaveCallbacks()
  return useMutation({
    mutationKey: sdocQueryKeys.save(),
    mutationFn: async ({ uid, source }: { uid: string; source: unknown }) =>
      docs.saveDocSource(await baseDocOf(queryClient, docs, uid), source),
    ...callbacks
  })
}

/** 改文档的内容层（如演示的讲稿与配音），版本来源 EDIT；缓存处理见 useSaveCallbacks */
export function useUpdateSdocDocContent() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  const callbacks = useSaveCallbacks()
  return useMutation({
    mutationKey: sdocQueryKeys.save(),
    mutationFn: async ({ uid, content }: { uid: string; content: unknown }) =>
      docs.updateDocContent(await baseDocOf(queryClient, docs, uid), content),
    ...callbacks
  })
}

/**
 * 新建本人私有文档（导入、套用模板）：成功后把返回的新文档写入完整文档缓存（画板打开时不再请求），
 * 并失效各分区列表、个人统计与标签。新文档没有旧缓存，不计入保存状态。
 */
export function useCreateSdocDocs() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ docs: drafts, source }: { docs: SdocDocSummary[]; source: SdocCreateSource }) =>
      docs.createDocs(drafts, source),
    onSuccess: (created) => {
      for (const doc of created) queryClient.setQueryData(sdocQueryKeys.doc(doc.uid), doc)
      void invalidateAll(queryClient, [LIST_KEY, sdocQueryKeys.myStats(), sdocQueryKeys.tags()])
    }
  })
}

/** 垃圾箱类修改后的失效：各文档本身、各分区列表、个人统计与标签，定义类文档连同定义查询 */
function useInvalidateDocs() {
  const queryClient = useQueryClient()
  return useCallback(
    (changed: SdocDocSummary[]) =>
      invalidateAll(queryClient, [
        ...changed.flatMap((doc) => [...docOwnKeys(doc), ...definitionKeys(doc)]),
        LIST_KEY,
        sdocQueryKeys.myStats(),
        sdocQueryKeys.tags()
      ]),
    [queryClient]
  )
}

/** 移入垃圾箱（只允许所有者，内置文档后端拒绝），返回实际改变的份数 */
export function useTrashSdocDocs() {
  const { docs } = useSdocRuntime()
  const invalidate = useInvalidateDocs()
  return useMutation({
    mutationFn: (targets: SdocDocSummary[]) => docs.trashDocs(targets.map((doc) => doc.uid)),
    onSuccess: (_count, targets) => invalidate(targets)
  })
}

/** 从垃圾箱恢复，返回实际改变的份数 */
export function useRestoreSdocDocs() {
  const { docs } = useSdocRuntime()
  const invalidate = useInvalidateDocs()
  return useMutation({
    mutationFn: (targets: SdocDocSummary[]) => docs.restoreDocs(targets.map((doc) => doc.uid)),
    onSuccess: (_count, targets) => invalidate(targets)
  })
}

/** 彻底删除垃圾箱中的文档，返回份数 */
export function usePurgeSdocDocs() {
  const { docs } = useSdocRuntime()
  const invalidate = useInvalidateDocs()
  return useMutation({
    mutationFn: (targets: SdocDocSummary[]) => docs.purgeDocs(targets.map((doc) => doc.uid)),
    onSuccess: (_count, targets) => invalidate(targets)
  })
}

/** 设置本人的收藏、收集箱状态（不给的项不变）；成功后失效该文档、各分区列表与个人统计 */
export function useSetSdocDocUserState() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      doc,
      favorite,
      inInbox
    }: {
      doc: SdocDocSummary
      favorite?: boolean
      inInbox?: boolean
    }) => docs.setUserState(doc.uid, { favorite, inInbox }),
    onSuccess: (_updated, { doc }) =>
      invalidateAll(queryClient, [...docOwnKeys(doc), LIST_KEY, sdocQueryKeys.myStats()])
  })
}

/* ---------------------------------------------------------------- 异步任务（AAF-143） */

/** 任务事件前缀：sdoc.job.progress / succeeded / failed / cancelled，载荷 {uid, kind, status, progress, step?, docUid?, failure?} */
const SDOC_JOB_EVENT_PREFIX = "sdoc.job."

/** 任务列表的公共前缀 */
const JOBS_KEY: QueryKey = ["sdoc", "jobs"]

/** 文档视频的公共前缀 */
const DOC_VIDEOS_KEY: QueryKey = ["sdoc", "doc-videos"]

const JOB_STATUSES: ReadonlySet<string> = new Set<SdocJobStatus>([
  "PENDING",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED"
])

function isJobStatus(value: unknown): value is SdocJobStatus {
  return typeof value === "string" && JOB_STATUSES.has(value)
}

/** 任务是否已结束（成功、失败或已取消） */
export function isJobFinished(status: SdocJobStatus): boolean {
  return status === "SUCCEEDED" || status === "FAILED" || status === "CANCELLED"
}

/** 事件载荷中的任务变化；载荷不完整时为 null */
interface SdocJobEventPayload {
  uid: string
  status: SdocJobStatus
  progress?: number
  step?: string
  docUid?: string
}

function jobEventOf(payload: Record<string, unknown>): SdocJobEventPayload | null {
  // failure 为失败详情，界面显示的失败原因以重取的任务 failureMessage 为准
  const { uid, status, progress, step, docUid } = payload
  if (typeof uid !== "string" || !isJobStatus(status)) return null
  return {
    uid,
    status,
    progress: typeof progress === "number" ? progress : undefined,
    step: typeof step === "string" ? step : undefined,
    docUid: typeof docUid === "string" ? docUid : undefined
  }
}

/** 把一次变化合进缓存中的任务列表；返回是否找到该任务 */
function patchJobLists(queryClient: QueryClient, change: SdocJobEventPayload): boolean {
  let found = false
  for (const [queryKey, jobs] of queryClient.getQueriesData<SdocJob[]>({ queryKey: JOBS_KEY })) {
    if (!jobs?.some((job) => job.uid === change.uid)) continue
    found = true
    queryClient.setQueryData<SdocJob[]>(queryKey, (current) =>
      current?.map((job) =>
        job.uid === change.uid
          ? {
              ...job,
              status: change.status,
              progress: change.progress ?? job.progress,
              step: change.step ?? job.step
            }
          : job
      )
    )
  }
  return found
}

/** 导入或追加成功后的失效：目标文档本身（完整、摘要、版本）、各分区列表、个人统计与标签 */
function invalidateJobTarget(queryClient: QueryClient, docUid: string) {
  const cached =
    queryClient.getQueryData<SdocDocSummary | null>(sdocQueryKeys.doc(docUid)) ??
    queryClient.getQueryData<SdocDocSummary | null>(sdocQueryKeys.summary(docUid))
  const keys: QueryKey[] = cached
    ? docOwnKeys(cached)
    : [
        sdocQueryKeys.doc(docUid),
        sdocQueryKeys.summary(docUid),
        sdocQueryKeys.parents(docUid),
        sdocQueryKeys.docVideos(docUid)
      ]
  return invalidateAll(queryClient, [
    ...keys,
    sdocQueryKeys.versions(docUid),
    LIST_KEY,
    sdocQueryKeys.myStats(),
    sdocQueryKeys.tags()
  ])
}

/**
 * 订阅任务事件并更新缓存：进度合进任务列表（找不到该任务时失效列表）；
 * 结束（成功、失败、取消）时失效任务列表以取回报告与结果文档，成功时另失效目标文档（docUid）与各分区列表。
 * 只在一个常驻处调用一次（导入模块，见 import/ImportDialog.tsx），避免重复失效。
 */
export function useSdocJobEvents() {
  const queryClient = useQueryClient()
  useEventSubscription(SDOC_JOB_EVENT_PREFIX, (event) => {
    const change = jobEventOf(event.payload)
    if (!change) {
      void queryClient.invalidateQueries({ queryKey: JOBS_KEY })
      return
    }
    const found = patchJobLists(queryClient, change)
    if (!found || isJobFinished(change.status)) {
      void queryClient.invalidateQueries({ queryKey: JOBS_KEY })
    }
    if (change.status === "SUCCEEDED" && change.docUid) {
      void invalidateJobTarget(queryClient, change.docUid)
    }
    // 导出成功后成片出现在文档视频中（AAF-148）；事件不一定带 docUid，按前缀失效
    if (change.status === "SUCCEEDED") {
      void queryClient.invalidateQueries({ queryKey: DOC_VIDEOS_KEY })
    }
  })
}

/** 本人最近的任务（新的在前）；active 时只列排队与处理中的。事件更新见 useSdocJobEvents */
export function useSdocJobs({
  active = false,
  kinds,
  enabled = true
}: {
  active?: boolean
  kinds?: SdocJobKind[]
  enabled?: boolean
} = {}) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.jobs(active, kinds),
    queryFn: () => docs.listJobs({ active, kinds }),
    enabled,
    ...USER_CACHE
  })
}

/** 新的或改变的任务放进各任务列表的最前（已有则替换），并失效列表与服务端对齐 */
function useJobWritten() {
  const queryClient = useQueryClient()
  return useCallback(
    (job: SdocJob) => {
      for (const [queryKey] of queryClient.getQueriesData<SdocJob[]>({ queryKey: JOBS_KEY })) {
        queryClient.setQueryData<SdocJob[]>(queryKey, (current) =>
          current ? [job, ...current.filter((item) => item.uid !== job.uid)] : current
        )
      }
      void queryClient.invalidateQueries({ queryKey: JOBS_KEY })
    },
    [queryClient]
  )
}

/** 提交导入任务；幂等键由调用方每次提交新生成 */
export function useSubmitSdocImport() {
  const { docs } = useSdocRuntime()
  const written = useJobWritten()
  return useMutation({
    mutationFn: (request: SdocImportRequest) => docs.submitImport(request),
    onSuccess: written
  })
}

/** 提交演示的讲稿、配音或数字人任务（AAF-144）；幂等键由调用方每次提交新生成，成功后的失效由 useSdocJobEvents 处理 */
export function useSubmitSdocMedia() {
  const { docs } = useSdocRuntime()
  const written = useJobWritten()
  return useMutation({
    mutationFn: (request: SdocMediaRequest) => docs.submitMedia(request),
    onSuccess: written
  })
}

/**
 * 扣费前预估（AAF-144 #14419）：所给页的配音、数字人预计时长与积分；pages 为空或 enabled 为 false 时不查询。
 * reviewedOnly 缺省（「生成视频」）只计审核通过的页；剪辑「更新配音与数字人」传 false（AAF-145）。
 * 按文档版本号缓存，文档改了（讲稿、审核状态、配音）即重新取；取不到时由调用方省略积分。
 */
export function useSdocCourseEstimate({
  uid,
  versionNo,
  pages,
  reviewedOnly,
  enabled = true
}: {
  uid: string
  versionNo: number | undefined
  pages: readonly number[]
  reviewedOnly?: boolean
  enabled?: boolean
}) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.courseEstimate(uid, versionNo ?? 0, pages, reviewedOnly ?? true),
    queryFn: () => docs.estimateCourse(uid, [...pages], reviewedOnly),
    enabled: enabled && pages.length > 0,
    staleTime: USER_STALE_MS,
    retry: false
  })
}

/** 提交导出讲解视频任务（AAF-144 #14407）；幂等键由调用方每次提交新生成，进度与结果由 useSdocJobEvents 合进任务列表 */
export function useSubmitSdocExport() {
  const { docs } = useSdocRuntime()
  const written = useJobWritten()
  return useMutation({
    mutationFn: (request: SdocExportRequest) => docs.submitExport(request),
    onSuccess: written
  })
}

/** 重试失败或已取消的任务 */
export function useRetrySdocJob() {
  const { docs } = useSdocRuntime()
  const written = useJobWritten()
  return useMutation({
    mutationFn: (uid: string) => docs.retryJob(uid),
    onSuccess: written
  })
}

/** 取消排队或处理中的任务 */
export function useCancelSdocJob() {
  const { docs } = useSdocRuntime()
  const written = useJobWritten()
  return useMutation({
    mutationFn: (uid: string) => docs.cancelJob(uid),
    onSuccess: written
  })
}

/** 文档里的视频的查询选项：单篇与多篇（视频列表跨文档）共用同一查询键 */
function docVideosQuery(docs: DocResolver, uid: string) {
  return {
    queryKey: sdocQueryKeys.docVideos(uid),
    queryFn: () => docs.listDocVideos(uid),
    ...USER_CACHE
  }
}

/** 文档里的视频（AAF-148，后端 sdocDocVideos）：最新成片、内容视频单元、其余旧成片；uid 为空时不查询 */
export function useSdocDocVideos(uid: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({ ...docVideosQuery(docs, uid ?? ""), enabled: uid !== null })
}

/** 多份文档里的视频，按 uids 顺序返回各自的查询结果（视频列表跨文档取邻近文档的视频） */
export function useSdocDocVideosOf(uids: readonly string[]) {
  const { docs } = useSdocRuntime()
  return useQueries({ queries: uids.map((uid) => docVideosQuery(docs, uid)) })
}

/** 文档所在系列（AAF-148，后端 sdocDocSeries）：按包含顺序；uid 为空时不查询 */
export function useSdocDocSeries(uid: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.docSeries(uid ?? ""),
    queryFn: () => (uid ? docs.getDocSeries(uid) : { container: null, items: [] }),
    enabled: uid !== null,
    ...USER_CACHE
  })
}
