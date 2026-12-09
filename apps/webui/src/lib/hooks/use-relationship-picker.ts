/**
 * useRelationshipPicker——关联字段数据逻辑
 * @author AaronZZH & Kiro
 */

import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect, useState } from "react"
import { useDebounce } from "use-debounce"

import { backendApi } from "@/lib/api/rest/backend-client"

export interface RelationOption {
  id: string
  label: string
  imageUrl?: string
  /** 目标记录的 stable_id；选项接口返回时用于匹配按 stable_id 声明的默认值 */
  stableId?: string
}

const MAX_RECENT = 5

const RECENT_KEY = (endpoint: string) => `aaf_recent_${endpoint}`

function readRecent(endpoint?: string): RelationOption[] {
  if (!endpoint || typeof window === "undefined") return []

  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY(endpoint)) ?? "[]") as RelationOption[]
  } catch {
    return []
  }
}

/** 把选项接口返回的记录映射为选项。 */
export function toRelationOption(
  record: Record<string, unknown>,
  displayField = "name"
): RelationOption {
  return {
    id: String(record.id),
    label: String(
      record.label ??
        record[displayField] ??
        record.displayName ??
        record.nickname ??
        record.username ??
        record.id
    ),
    ...(typeof record.imageUrl === "string" ? { imageUrl: record.imageUrl } : {}),
    ...(typeof record.stableId === "string" ? { stableId: record.stableId } : {})
  }
}

/** 构造选项请求地址；extraParams 为 EntityDef 声明的附加查询参数。 */
export function buildRelationOptionsUrl(
  searchEndpoint: string,
  options: { query?: string; limit?: number; extraParams?: Record<string, string> } = {}
): string {
  const params = new URLSearchParams({ limit: String(options.limit ?? 20) })
  if (options.query) params.set("q", options.query)
  for (const [key, value] of Object.entries(options.extraParams ?? {})) {
    if (key !== "q" && key !== "limit") params.set(key, value)
  }
  return `${searchEndpoint}?${params.toString()}`
}

/** 查询并管理关系字段的最近选择。 */
export function useRelationshipPicker(
  searchEndpoint?: string,
  displayField = "name",
  extraParams?: Record<string, string>
) {
  const [query, setQuery] = useState("")
  const [recent, setRecent] = useState<RelationOption[]>(() => readRecent(searchEndpoint))
  const [debouncedQuery] = useDebounce(query, 300)
  const normalizedQuery = debouncedQuery.trim()

  useEffect(() => {
    setQuery("")
    setRecent(readRecent(searchEndpoint))
  }, [searchEndpoint])

  const optionsQuery = useQuery({
    queryKey: [
      "relationship-picker",
      searchEndpoint,
      displayField,
      normalizedQuery,
      ...(extraParams ? [extraParams] : [])
    ],
    queryFn: async (): Promise<RelationOption[]> => {
      if (!searchEndpoint) return []

      const records = await backendApi.get<Record<string, unknown>[]>(
        buildRelationOptionsUrl(searchEndpoint, { query: normalizedQuery, extraParams })
      )
      return records.map((record) => toRelationOption(record, displayField))
    },
    enabled: Boolean(searchEndpoint)
  })

  const recordRecent = useCallback(
    (option: RelationOption) => {
      if (!searchEndpoint) return

      setRecent((previous) => {
        const next = [option, ...previous.filter((item) => item.id !== option.id)].slice(
          0,
          MAX_RECENT
        )
        localStorage.setItem(RECENT_KEY(searchEndpoint), JSON.stringify(next))
        return next
      })
    },
    [searchEndpoint]
  )

  return {
    query,
    setQuery,
    displayOptions: optionsQuery.data ?? recent,
    loading: optionsQuery.isFetching,
    recordRecent
  }
}
