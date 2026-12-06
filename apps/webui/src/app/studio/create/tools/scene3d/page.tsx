/**
 * 工具-3D 场景（AAF-130 #13012）：左侧画布与部件面板，右侧按技能锁定"3D 场景"角色的对话。
 *
 * 对话使用独立线程 key 并隐藏工具栏，与 /studio/chat 的会话互不共享；
 * scene_control 指令卡片仅在本页通过 toolkit 注入。three 相关组件仅客户端渲染。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Box } from "lucide-react"
import dynamic from "next/dynamic"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { Chatter } from "@/features/chatter"
import { PartPanel } from "@/features/scene3d/PartPanel"
import { SceneQuickActions } from "@/features/scene3d/SceneQuickActions"
import { SceneRoleNotice } from "@/features/scene3d/SceneRoleNotice"
import { sceneControlToolkit } from "@/features/scene3d/scene-control-toolkit"
import { useStudioHeader } from "@/layouts/studio/header-store"
import { useSceneManifest } from "@/lib/api/rest/scene3d"

const SCENE_ID = "robot"
const SCENE_SKILL = "system.skill.scene-3d-control"
const SCENE_THREAD_STORAGE_KEY = "aaf:scene3d-thread-id"

const SceneCanvas = dynamic(
  () => import("@/features/scene3d/SceneCanvas").then((m) => m.SceneCanvas),
  { ssr: false, loading: () => <Skeleton className="size-full rounded-none" /> }
)

export default function Scene3dToolPage() {
  useStudioHeader({ back: { href: "/studio/create/tools", label: "返回工具箱" } })
  const { data: manifest, isPending, isError } = useSceneManifest(SCENE_ID)

  return (
    <div className="flex h-full min-h-0">
      <section className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <header className="flex shrink-0 items-center gap-2">
          <Box className="size-5 text-muted-foreground" />
          <h1 className="font-semibold text-lg">3D 场景{manifest ? ` · ${manifest.name}` : ""}</h1>
        </header>
        <SceneRoleNotice />
        {isError ? (
          <Alert variant="destructive">
            <AlertTitle>场景清单加载失败</AlertTitle>
            <AlertDescription>请刷新页面后重试</AlertDescription>
          </Alert>
        ) : isPending ? (
          <Skeleton className="min-h-0 flex-1 rounded-xl" />
        ) : (
          <div className="flex min-h-0 flex-1 gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="min-h-0 flex-1 overflow-hidden rounded-xl border bg-muted/30">
                <SceneCanvas manifest={manifest} />
              </div>
              <SceneQuickActions manifest={manifest} className="shrink-0" />
            </div>
            <PartPanel manifest={manifest} className="w-72 shrink-0" />
          </div>
        )}
      </section>
      <aside className="flex w-[420px] shrink-0 flex-col border-l">
        <div className="min-h-0 flex-1">
          <Chatter
            preset="ai"
            layout="page"
            agentSkill={SCENE_SKILL}
            threadStorageKey={SCENE_THREAD_STORAGE_KEY}
            toolkit={sceneControlToolkit}
            hideToolbar
          />
        </div>
      </aside>
    </div>
  )
}
