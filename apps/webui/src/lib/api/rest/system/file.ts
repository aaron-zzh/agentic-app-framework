/**
 * 平台文件 API 客户端与 TanStack Query hooks（后端 FileController，/system/files）：
 * 分页列出当前用户的文件（文件名模糊匹配、MIME 类型精确匹配），删除文件。
 * 上传走 lib/hooks/use-file-upload 的 uploadFile，这里不重复。
 *
 * @author AaronZZH & Kiro
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { backendApi } from "../backend-client"
import { buildQuery, type PageResult } from "../crud"

const BASE = "/system/files"

/** 文件记录（后端 FileRecordVO） */
export interface FileRecord {
  id: number
  key: string
  /** 受控访问地址：本地存储为 /api/system/files/{id}/content，对象存储为签名地址 */
  url: string
  originalName: string
  mimeType: string | null
  size: number
  uploaderId: number
  createTime: string
}

export interface FileRecordListParams {
  pageNo?: number
  pageSize?: number
  /** 原始文件名，模糊匹配 */
  originalName?: string
  /** MIME 类型，精确匹配 */
  mimeType?: string
}

export const fileApi = {
  /** 分页查询当前用户的文件 */
  list: (params: FileRecordListParams = {}) =>
    backendApi.get<PageResult<FileRecord>>(`${BASE}${buildQuery({ ...params })}`),

  /** 删除文件 */
  delete: (id: number) => backendApi.delete<void>(`${BASE}/${id}`)
}

export const fileQueryKeys = {
  all: ["system-files"] as const,
  list: (params: FileRecordListParams) => ["system-files", "list", params] as const
}

/** 文件列表 */
export function useFileRecords(params: FileRecordListParams) {
  return useQuery({
    queryKey: fileQueryKeys.list(params),
    queryFn: () => fileApi.list(params),
    placeholderData: (previous) => previous
  })
}

/** 删除一个或多个文件，完成后刷新列表；后端没有批量接口，逐个删除 */
export function useDeleteFiles() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: number[]) => {
      for (const id of ids) await fileApi.delete(id)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: fileQueryKeys.all })
  })
}
