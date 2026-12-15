/**
 * 数据源注册表：组件树经 { "@path": "/source/数据源/…" } 绑定外部数据，引擎按数据源的查询用 TanStack Query 读取。
 * 每个数据源声明结果的 zod schema（字段带语义标注）与查询（queryKey + queryFn，经文档解析器取数）；
 * queryKey 与其他地方用的一致，保存或任务事件刷新后组件随之更新。由外壳经 SdocRuntimeProvider 提供。
 *
 * @author AaronZZH & Kiro
 */

import type { z } from "zod"
import type { DocResolver } from "./resolvers"

export interface SourceQuery {
  queryKey: readonly unknown[]
  queryFn: () => Promise<unknown>
}

export interface SourceRegistration {
  key: string
  label: string
  description: string
  /** 结果的形状，字段经 semantic() 标注语义 */
  schema: z.ZodType
  query: (docs: DocResolver) => SourceQuery
}

export type SourceRegistry = ReadonlyMap<string, SourceRegistration>

export function createSourceRegistry(registrations: SourceRegistration[]): SourceRegistry {
  return new Map(registrations.map((registration) => [registration.key, registration]))
}
