/**
 * 智能文档查询：经外壳提供的 DocResolver 读取，当前为本地实现，接口就绪后只替换解析器。
 *
 * @example
 * const { data: docs } = useSdocDocs({ section: "recent" })
 * const { data: doc } = useSdocDoc(uid)
 * const save = useSaveSdocDocSource()
 * save.mutate({ uid, source })
 *
 * @author AaronZZH & Kiro
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import type { SdocListSection } from "../runtime/structure"
import { COCKPIT_STRUCTURE_UID } from "./cockpit"

export const sdocQueryKeys = {
  all: ["sdoc"] as const,
  docs: (section: SdocListSection) => ["sdoc", "docs", section] as const,
  doc: (uid: string) => ["sdoc", "doc", uid] as const,
  shortCode: (code: string) => ["sdoc", "short-code", code] as const,
  parents: (uid: string) => ["sdoc", "parents", uid] as const,
  apps: (keys?: string[]) => ["sdoc", "apps", keys ?? "all"] as const,
  structure: (uid: string) => ["sdoc", "structure", uid] as const,
  moduleDef: (key: string) => ["sdoc", "module-def", key] as const,
  viewDef: (key: string) => ["sdoc", "view-def", key] as const,
  widgetDefs: () => ["sdoc", "widget-defs"] as const,
  myStats: () => ["sdoc", "my-stats"] as const,
  modified: (uid: string) => ["sdoc", "modified", uid] as const,
  tags: () => ["sdoc", "tags"] as const
}

export function useSdocDocs({ section }: { section: SdocListSection }) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.docs(section),
    queryFn: () => docs.listDocs(section)
  })
}

/** 包含该文档的父文档 */
export function useSdocParents(uid: string) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.parents(uid),
    queryFn: () => docs.listParents(uid)
  })
}

export function useSdocDoc(uid: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.doc(uid ?? ""),
    queryFn: () => (uid ? docs.getDoc(uid) : null),
    enabled: uid !== null
  })
}

/** 按短码取文档；code 为空时不查询 */
export function useSdocDocByShortCode(code: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.shortCode(code ?? ""),
    queryFn: () => (code ? docs.getDocByShortCode(code) : null),
    enabled: code !== null
  })
}

/** 内置应用；传 keys 时按结构文档中声明的顺序返回 */
export function useSdocApps(keys?: string[]) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.apps(keys),
    queryFn: () => docs.listApps(keys)
  })
}

/** 数字座舱的应用结构文档 */
export function useAppStructure(uid: string = COCKPIT_STRUCTURE_UID) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.structure(uid),
    queryFn: () => docs.getStructure(uid)
  })
}

/** 全部组件定义，按组件键索引 */
export function useSdocWidgetDefs() {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.widgetDefs(),
    queryFn: () => docs.listWidgetDefs(),
    select: (defs) => new Map(defs.map((def) => [def.key, def]))
  })
}

export function useModuleDef(key: string) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.moduleDef(key),
    queryFn: () => docs.getModuleDef(key)
  })
}

/** 视图种类的定义文档（内容层）；key 为空时不查 */
export function useViewDef(key: string | null) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.viewDef(key ?? ""),
    queryFn: () => docs.getViewDef(key ?? ""),
    enabled: Boolean(key)
  })
}

/** 当前用户的个人统计 */
export function useSdocMyStats() {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.myStats(),
    queryFn: () => docs.getMyStats()
  })
}

/** 标签及使用次数 */
export function useSdocTags() {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.tags(),
    queryFn: () => docs.listTags()
  })
}

/** 文档源码是否被本地修改过（「源码」视图显示「恢复默认」） */
export function useSdocDocModified(uid: string) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.modified(uid),
    queryFn: () => docs.isDocSourceModified(uid)
  })
}

/**
 * 保存文档源码（内容层，有视图层时连同视图层）。座舱定义（结构、导航、模块）与列表都可能引用该文档，保存后整体刷新智能文档查询。
 */
export function useSaveSdocDocSource() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ uid, source }: { uid: string; source: unknown }) =>
      docs.saveDocSource(uid, source),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sdocQueryKeys.all })
  })
}

/** 恢复文档的内置源码 */
export function useResetSdocDocSource() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (uid: string) => docs.resetDocSource(uid),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sdocQueryKeys.all })
  })
}

/** 改文档的内容层（如演示的讲稿与配音）；保存后刷新智能文档查询 */
export function useUpdateSdocDocContent() {
  const { docs } = useSdocRuntime()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ uid, content }: { uid: string; content: unknown }) =>
      docs.updateDocContent(uid, content),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sdocQueryKeys.all })
  })
}
