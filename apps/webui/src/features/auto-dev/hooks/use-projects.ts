/**
 * 开发项目的查询与创建
 * @author AaronZZH & Kiro
 */

"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { autoDevApi } from "@/lib/api/rest/auto-dev/api"
import type { ProjectCreateInput } from "@/lib/api/rest/auto-dev/types"
import { autoDevKeys } from "./query-keys"

export function useProjects() {
  return useQuery({ queryKey: autoDevKeys.projects, queryFn: autoDevApi.projects })
}

export function useProject(id: number) {
  return useQuery({ queryKey: autoDevKeys.project(id), queryFn: () => autoDevApi.project(id) })
}

export function useCreateProject() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ProjectCreateInput) => autoDevApi.createProject(input),
    onSuccess: () => {
      toast.success("项目已创建")
      queryClient.invalidateQueries({ queryKey: autoDevKeys.projects })
    }
  })
}
