/**
 * 自动开发入口：开发项目列表与新建项目
 * @author AaronZZH & Kiro
 */

"use client"

import { Plus } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ProjectCard } from "@/features/auto-dev/components/ProjectCard"
import { ProjectCreateDialog } from "@/features/auto-dev/components/ProjectCreateDialog"
import { useProjects } from "@/features/auto-dev/hooks/use-projects"

const TOOL_LINKS = [
  { href: "/auto-dev/docs", label: "开发文档" },
  { href: "/auto-dev/log", label: "开发日志" },
  { href: "/auto-dev/ci", label: "CI/CD" },
  { href: "/auto-dev/stats", label: "迭代统计" },
  { href: "/auto-dev/review", label: "AI 产出" }
] as const

export function AutoDevProjectsView() {
  const { data: projects, isLoading, isError } = useProjects()
  const [creating, setCreating] = useState(false)

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-semibold text-xl">自动开发</h1>
          <p className="text-muted-foreground text-sm">
            把需求拆成小任务，交给 kiro-cli 在本机完成
          </p>
        </div>
        <Button className="h-10" onClick={() => setCreating(true)}>
          <Plus />
          新建项目
        </Button>
      </div>

      <nav className="flex flex-wrap gap-2 text-sm">
        {TOOL_LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-full border px-3 py-1 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
          >
            {item.label}
          </Link>
        ))}
      </nav>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : null}
      {isError ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
          读取失败。请确认后端已开启 aaf.autodev.enabled，并且当前账号是管理员
        </p>
      ) : null}
      {projects && projects.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
          还没有项目，先新建一个。目录必须在服务端配置的允许根目录之内
        </p>
      ) : null}
      {projects && projects.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      ) : null}

      {creating ? <ProjectCreateDialog open onOpenChange={setCreating} /> : null}
    </div>
  )
}
