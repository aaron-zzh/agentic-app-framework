/**
 * 智能文档查询：经外壳提供的 DocResolver 读取，当前为本地实现，接口就绪后只替换解析器。
 *
 * @example
 * const { data: docs } = useSdocDocs({ section: "recent" })
 * const { data: doc } = useSdocDoc(uid)
 *
 * @author AaronZZH & Kiro
 */

import { useQuery } from "@tanstack/react-query"
import type { SdocListSection } from "../runtime/resolvers"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { COCKPIT_STRUCTURE_UID } from "./structure"

export const sdocQueryKeys = {
  all: ["sdoc"] as const,
  docs: (section: SdocListSection) => ["sdoc", "docs", section] as const,
  doc: (uid: string) => ["sdoc", "doc", uid] as const,
  apps: (keys?: string[]) => ["sdoc", "apps", keys ?? "all"] as const,
  structure: (uid: string) => ["sdoc", "structure", uid] as const,
  moduleDef: (key: string) => ["sdoc", "module-def", key] as const,
  myStats: () => ["sdoc", "my-stats"] as const,
  tags: () => ["sdoc", "tags"] as const
}

export function useSdocDocs({ section }: { section: SdocListSection }) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.docs(section),
    queryFn: () => docs.listDocs(section)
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

export function useModuleDef(key: string) {
  const { docs } = useSdocRuntime()
  return useQuery({
    queryKey: sdocQueryKeys.moduleDef(key),
    queryFn: () => docs.getModuleDef(key)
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