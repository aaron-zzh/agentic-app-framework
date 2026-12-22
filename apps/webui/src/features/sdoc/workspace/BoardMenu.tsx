/**
 * 画板的「更多」菜单（头部末尾的三个点）：所有画板都支持的操作。
 * - 视图：文档注册的视图，带图标；头部宽度不够、图标切换隐藏时在这里切换；当前为视频视图时另有视频设置（连播、模式、倍速，本地偏好）；
 * - 模式：浏览（预览）与编辑，交给渲染引擎；
 * - 刷新（重取该文档、其类型、父文档与版本列表，定义类文档连同定义查询，见 useRefreshSdocDoc）、
 *   版本历史（右侧抽屉，只读查看与比较，见 history/VersionHistorySheet；内置文档与垃圾箱中的文档也可查看）、
 *   复制链接（文档的短路径 /sdoc/{短码}）、创建副本（内置与本人文档统一：复制为本人私有副本，成功后在本画板打开；
 *   定义文档与垃圾箱中的文档不能复制，不显示该项）、导出视频（仅在线演示，发 presentation.record 打开导出对话框）、
 *   分享（待接入）、收藏与收集箱（本人状态，任何可读文档）、用应用打开（待接入）；
 * - 移入垃圾箱（提示中可撤销）或恢复（已在垃圾箱时）：内置文档只读，不显示；是否本人所有由后端校验；彻底删除在「垃圾箱」目录；
 * - 全屏：画板铺满窗口，拉灯绳或按 Esc 退出；
 * - 关闭画板。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useBoolean } from "@aaf/hooks"
import {
  AppWindow,
  ArchiveRestore,
  Clapperboard,
  CopyPlus,
  Eye,
  History,
  Inbox,
  Link,
  Maximize2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Share2,
  Star,
  Trash2,
  X
} from "lucide-react"
import { toast } from "sonner"
import { buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import type { SdocDocSummary } from "../data/fixtures"
import {
  useCopySdocDoc,
  useRefreshSdocDoc,
  useRestoreSdocDocs,
  useSdocApps,
  useSetSdocDocUserState,
  useTrashSdocDocs
} from "../data/queries"
import { VersionHistorySheet } from "../history/VersionHistorySheet"
import { isOfType, SDOC_TYPE_CODES } from "../runtime/doc-types"
import { getSdocIcon } from "../runtime/icons"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { VideoSettingsMenu } from "../video/VideoSettingsMenu"
import { useOpenDoc } from "./use-open-doc"
import { docPath } from "./workspace-path"

export type BoardMode = "browse" | "edit"

/** 定义文档的类型（组件、模块、视图、插件、应用）：有唯一定义键，后端不允许复制 */
const DEFINITION_TYPE_CODES = [
  SDOC_TYPE_CODES.widget,
  SDOC_TYPE_CODES.module,
  SDOC_TYPE_CODES.view,
  SDOC_TYPE_CODES.plugin,
  SDOC_TYPE_CODES.app
] as const

/** 能否复制为本人文档：定义文档与垃圾箱中的文档不能 */
function canCopy(doc: SdocDocSummary) {
  return !doc.trashed && !DEFINITION_TYPE_CODES.some((code) => isOfType(doc, code))
}

interface BoardMenuProps {
  doc: SdocDocSummary | null
  views: string[]
  currentView: string | null
  onViewChange: (view: string) => void
  mode: BoardMode
  onModeChange: (mode: BoardMode) => void
  onFullscreen: () => void
  onClose: () => void
}

async function copyLink(doc: SdocDocSummary) {
  const url = `${window.location.origin}${docPath(doc.shortCode)}`
  try {
    await navigator.clipboard.writeText(url)
    toast.success("已复制链接", { description: url })
  } catch {
    toast.error("复制失败", { description: url })
  }
}

export function BoardMenu({
  doc,
  views,
  currentView,
  onViewChange,
  mode,
  onModeChange,
  onFullscreen,
  onClose
}: BoardMenuProps) {
  const { views: runtimeViews, commands } = useSdocRuntime()
  const { data: apps = [] } = useSdocApps()
  const refresh = useRefreshSdocDoc()
  const copyDoc = useCopySdocDoc()
  const userState = useSetSdocDocUserState()
  const trashDocs = useTrashSdocDocs()
  const restoreDocs = useRestoreSdocDocs()
  const openDoc = useOpenDoc()
  const history = useBoolean(false)

  // 创建副本后在本画板打开：按下菜单时本画板已成为焦点（SenseContainer 的 onPointerDown），useOpenDoc 打开到焦点画板
  const createCopy = (source: SdocDocSummary) =>
    copyDoc.mutate(
      { ref: source.uid },
      {
        onSuccess: (copy) => {
          openDoc(copy.uid)
          toast.success(`已创建副本「${copy.title}」`, {
            description: "副本只有你可见、可修改，可在「最近」中找到"
          })
        },
        onError: (error) => toast.error("创建副本失败", { description: error.message })
      }
    )

  const toggleUserState = (
    target: SdocDocSummary,
    state: { favorite?: boolean; inInbox?: boolean }
  ) =>
    userState.mutate(
      { doc: target, ...state },
      { onError: (error) => toast.error("操作失败", { description: error.message }) }
    )

  const restore = (target: SdocDocSummary) =>
    restoreDocs.mutate([target], {
      onSuccess: () => toast.success(`已恢复「${target.title}」`),
      onError: (error) => toast.error("恢复失败", { description: error.message })
    })

  // 移入垃圾箱后可在提示中撤销（即恢复）；彻底删除在「垃圾箱」目录中
  const trash = (target: SdocDocSummary) =>
    trashDocs.mutate([target], {
      onSuccess: () =>
        toast.success(`已移入垃圾箱「${target.title}」`, {
          description: "可在「垃圾箱」中恢复或彻底删除",
          action: { label: "撤销", onClick: () => restore(target) }
        }),
      onError: (error) => toast.error("移入垃圾箱失败", { description: error.message })
    })

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="画板操作"
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {doc && (
            <>
              {views.length > 0 && currentView && (
                <DropdownMenuGroup>
                  <DropdownMenuLabel>视图</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={currentView} onValueChange={onViewChange}>
                    {views.map((view) => {
                      const registration = runtimeViews.get(view)
                      const Icon = getSdocIcon(registration?.icon ?? "square")
                      return (
                        <DropdownMenuRadioItem key={view} value={view}>
                          <Icon className="size-4" />
                          {registration?.label ?? view}
                        </DropdownMenuRadioItem>
                      )
                    })}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              )}
              {currentView === "video" && (
                <>
                  <DropdownMenuSeparator />
                  <VideoSettingsMenu />
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>模式</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={mode}
                  onValueChange={(value: string) =>
                    onModeChange(value === "edit" ? "edit" : "browse")
                  }
                >
                  <DropdownMenuRadioItem value="browse">
                    <Eye className="size-4" />
                    预览
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="edit">
                    <Pencil className="size-4" />
                    编辑
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => void refresh(doc)}>
                  <RefreshCw className="size-4" />
                  刷新
                </DropdownMenuItem>
                <DropdownMenuItem onClick={history.onTrue}>
                  <History className="size-4" />
                  版本历史
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void copyLink(doc)}>
                  <Link className="size-4" />
                  复制链接
                </DropdownMenuItem>
                {canCopy(doc) && (
                  <DropdownMenuItem disabled={copyDoc.isPending} onClick={() => createCopy(doc)}>
                    <CopyPlus className="size-4" />
                    创建副本
                  </DropdownMenuItem>
                )}
                {/* 导出视频：打开菜单时本画板已获得焦点（BoardFrame 按下即聚焦），导出对话框按焦点文档提交 */}
                {isOfType(doc, SDOC_TYPE_CODES.presentation) && !doc.trashed && (
                  <DropdownMenuItem
                    onClick={() =>
                      commands.dispatch({
                        target: { kind: "focused" },
                        type: "presentation.record"
                      })
                    }
                  >
                    <Clapperboard className="size-4" />
                    导出视频
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem disabled>
                  <Share2 className="size-4" />
                  分享（待接入）
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={userState.isPending}
                  onClick={() => toggleUserState(doc, { favorite: !doc.favorite })}
                >
                  <Star className="size-4" />
                  {doc.favorite ? "取消收藏" : "收藏"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={userState.isPending}
                  onClick={() => toggleUserState(doc, { inInbox: !doc.inInbox })}
                >
                  <Inbox className="size-4" />
                  {doc.inInbox ? "移出收集箱" : "加入收集箱"}
                </DropdownMenuItem>
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <AppWindow className="size-4" />
                    用应用打开
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="w-44">
                    {apps
                      .filter((app) => !app.href)
                      .slice(0, 5)
                      .map((app) => (
                        <DropdownMenuItem key={app.key} disabled>
                          {app.name}
                        </DropdownMenuItem>
                      ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              </DropdownMenuGroup>
              {/* 内置文档只读，不显示；是否本人所有由后端校验 */}
              {!doc.builtin && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    {doc.trashed ? (
                      <DropdownMenuItem
                        disabled={restoreDocs.isPending}
                        onClick={() => restore(doc)}
                      >
                        <ArchiveRestore className="size-4" />
                        恢复
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={trashDocs.isPending}
                        onClick={() => trash(doc)}
                      >
                        <Trash2 className="size-4" />
                        移入垃圾箱
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuGroup>
                </>
              )}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onClick={onFullscreen}>
            <Maximize2 className="size-4" />
            全屏
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onClose}>
            <X className="size-4" />
            关闭画板
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* 抽屉放在菜单外：菜单关闭后仍保持打开；内置文档、垃圾箱中的文档也可查看 */}
      {doc && (
        <VersionHistorySheet doc={doc} open={history.value} onOpenChange={history.setValue} />
      )}
    </>
  )
}
