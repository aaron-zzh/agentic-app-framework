/**
 * 项目列表里的一张项目卡
 * @author AaronZZH & Kiro
 */

import { FolderGit2 } from "lucide-react"
import Link from "next/link"
import type { DevProject } from "@/lib/api/rest/auto-dev/types"

interface ProjectCardProps {
  project: DevProject
}

export function ProjectCard({ project }: ProjectCardProps) {
  return (
    <Link
      href={`/auto-dev/${project.id}`}
      className="block space-y-2 rounded-xl border bg-card px-4 py-4 transition-colors hover:bg-muted/50"
    >
      <div className="flex items-center gap-2">
        <FolderGit2 className="size-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1 truncate font-medium">{project.name}</p>
      </div>
      <p className="break-all text-muted-foreground text-xs">{project.rootPath}</p>
      <p className="text-muted-foreground text-xs">
        并发 {project.maxConcurrency} · 验证命令 {project.verifyCommands.length} 条
        {project.autoStart ? " · 自动开始" : ""}
      </p>
    </Link>
  )
}
