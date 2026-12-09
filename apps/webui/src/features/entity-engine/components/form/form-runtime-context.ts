/**
 * 实体表单运行时上下文——向字段适配器提供当前记录 ID 与上传进行中登记
 * @author AaronZZH & Kiro
 *
 * 由 FormView 提供；字段在表单外使用时上下文为 null，适配器需自行降级为无操作。
 *
 * @example
 * ```tsx
 * const runtime = useEntityFormRuntime()
 * runtime?.setUploadPending(name, true)
 * const selfId = runtime?.recordId
 * ```
 */

"use client"

import { createContext, useContext } from "react"

import type { FieldDef } from "@/lib/types/entity"

export interface EntityFormRuntime {
  /** 编辑中记录的 ID；新建时为 undefined */
  recordId?: string
  /** 实体全部字段定义；关系字段 dependsOn 据此按 name 或 writeKey 解析依赖字段 */
  fields: readonly FieldDef[]
  /** 登记字段上传是否进行中；存在进行中的上传时表单拒绝提交 */
  setUploadPending: (fieldName: string, pending: boolean) => void
}

export const EntityFormRuntimeContext = createContext<EntityFormRuntime | null>(null)

/** 读取实体表单运行时上下文；不在 FormView 内时返回 null。 */
export function useEntityFormRuntime(): EntityFormRuntime | null {
  return useContext(EntityFormRuntimeContext)
}
