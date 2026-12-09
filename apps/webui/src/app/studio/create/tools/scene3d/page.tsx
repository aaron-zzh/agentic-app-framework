/**
 * 工具-3D 场景（AAF-130 #13012；AAF-133 #S5 改为读取资产）：画布与部件面板占满主体，对话由 Studio 全局助理以 panel 承载。
 *
 * 场景即当前工作区内已解析的 3D 资产：当前资产写入 URL `?asset={stableId}`，缺省取列表第一项（按更新时间倒序）；
 * 无可选资产时显示空态与资产管理入口，资产不可用（404）时就地提示并可改选其他资产。
 * 页面向全局 Chatter 登记技能锁定"3D 场景"角色、独立线程 key、scene_control toolkit 与当前资产上下文，
 * 与 /studio/chat 及普通助理会话互不共享；离开页面恢复普通助理与浮窗。three 相关组件仅客户端渲染。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Box } from "lucide-react"
import dynamic from "next/dynamic"
import { useQueryState } from "nuqs"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { useChatterLayoutPreference, useChatterPageSession } from "@/features/chatter"
import { PartPanel } from "@/features/scene3d/PartPanel"
import { SceneAssetEmpty } from "@/features/scene3d/SceneAssetEmpty"
import { SceneAssetPicker } from "@/features/scene3d/SceneAssetPicker"
import { SceneQuickActions } from "@/features/scene3d/SceneQuickActions"
import { SceneRoleNotice } from "@/features/scene3d/SceneRoleNotice"
import { sceneControlToolkit } from "@/features/scene3d/scene-control-toolkit"
import { useStudioHeader } from "@/layouts/studio/header-store"
import { isSceneAssetUnavailable, useSceneAssets, useSceneManifest } from "@/lib/api/rest/scene3d"

const SCENE_SKILL = "system.skill.scene-3d-control"
const SCENE_THREAD_STORAGE_KEY = "aaf:scene3d-thread-id"
const SCENE_CHATTER_TITLE = "3D 场景助理"

/** 3D 场景助理欢迎页建议：引导对话控制画面与结构问答（模块级常量，引用稳定） */
const SCENE_SUGGESTIONS = [
  { prompt: "让机器人挥手，并高亮挥手动作带动的部件" },
  { prompt: "这个模型由哪些部件组成？" },
  { prompt: "切换成生气的表情" },
  { prompt: "复位场景" }
]
/** URL 中记录当前资产 stable_id 的参数名 */
const ASSET_PARAM = "asset"

const SceneCanvas = dynamic(
  () => import("@/features/scene3d/SceneCanvas").then((m) => m.SceneCanvas),
  { ssr: false, loading: () => <Skeleton className="size-full rounded-none" /> }
)

export default function Scene3dToolPage() {
  useStudioHeader({ back: { href: "/studio/create/tools", label: "返回工具箱" } })
  useChatterLayoutPreference("panel")

  const [assetParam, setAssetParam] = useQueryState(ASSET_PARAM)
  const assets = useSceneAssets()
  const assetId = assetParam ?? assets.data?.[0]?.stableId
  const manifest = useSceneManifest(assetId)

  // 当前资产作为页面上下文随会话提交，助理据此填写 scene_control 的 assetId（只是提示，工具仍完整校验）
  useChatterPageSession({
    agentSkill: SCENE_SKILL,
    threadStorageKey: SCENE_THREAD_STORAGE_KEY,
    toolkit: sceneControlToolkit,
    title: SCENE_CHATTER_TITLE,
    pageContext: { assetId },
    suggestions: SCENE_SUGGESTIONS
  })

  const hasAssets = (assets.data?.length ?? 0) > 0

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col gap-3 p-4">
      <header className="flex shrink-0 items-center gap-2">
        <Box className="size-5 text-muted-foreground" />
        <h1 className="min-w-0 truncate font-semibold text-lg">
          3D 场景{manifest.data ? ` · ${manifest.data.name}` : ""}
        </h1>
        {assets.data && hasAssets ? (
          <SceneAssetPicker
            assets={assets.data}
            value={assetId}
            onChange={(stableId) => void setAssetParam(stableId)}
            className="ml-auto"
          />
        ) : null}
      </header>
      <SceneRoleNotice />
      {assets.isError ? (
        <Alert variant="destructive">
          <AlertTitle>3D 模型列表加载失败</AlertTitle>
          <AlertDescription>请刷新页面后重试</AlertDescription>
        </Alert>
      ) : assets.isPending ? (
        <Skeleton className="min-h-0 flex-1 rounded-xl" />
      ) : !hasAssets ? (
        <SceneAssetEmpty />
      ) : manifest.isError ? (
        <Alert variant="destructive">
          <AlertTitle>
            {isSceneAssetUnavailable(manifest.error) ? "该 3D 模型不可用" : "场景清单加载失败"}
          </AlertTitle>
          <AlertDescription>
            {isSceneAssetUnavailable(manifest.error)
              ? "模型不存在、尚未解析完成或不属于当前工作区，请在右上角选择其他模型"
              : "请刷新页面后重试"}
          </AlertDescription>
        </Alert>
      ) : manifest.isPending ? (
        <Skeleton className="min-h-0 flex-1 rounded-xl" />
      ) : (
        <div className="flex min-h-0 flex-1 gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="min-h-0 flex-1 overflow-hidden rounded-xl border bg-muted/30">
              <SceneCanvas key={manifest.data.assetId} manifest={manifest.data} />
            </div>
            <SceneQuickActions manifest={manifest.data} className="shrink-0" />
          </div>
          <PartPanel manifest={manifest.data} className="w-72 shrink-0" />
        </div>
      )}
    </section>
  )
}
