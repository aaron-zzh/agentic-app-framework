/**
 * 视频剪辑首页（视图种类 video-edit-home，应用文档「视频剪辑」的默认视图，地址 /sdoc/video-edit）：
 * - 新建：导入素材、从演示生成、空白新建，都还在开发中，点击在画板打开「开发中」文档；
 * - 我的剪辑：剪辑文档的类型尚未定义，先显示空状态，并给出去在线演示的入口。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Clapperboard, FilePlus, Film, Presentation } from "lucide-react"
import { Button } from "@/components/ui/button"
import { COMING_SOON_DOC_UID } from "../data/coming-soon"
import { appDocUid } from "../data/fixtures"
import type { ViewRenderProps } from "../runtime/view-registry"
import { useOpenDoc } from "../workspace/use-open-doc"
import { AppHome, AppHomeSection, CreateCard, CreateCards } from "./app-home"

export function VideoEditHomeView({ doc }: ViewRenderProps) {
  const openDoc = useOpenDoc()
  const comingSoon = () => openDoc(COMING_SOON_DOC_UID)

  return (
    <AppHome title={doc.title} summary={doc.summary}>
      <AppHomeSection title="新建剪辑">
        <CreateCards>
          <CreateCard
            icon={<Film />}
            title="导入素材"
            description="图片、视频与音频放进多轨时间线"
            developing
            onClick={comingSoon}
          />
          <CreateCard
            icon={<Presentation />}
            title="从演示生成"
            description="把一份演示的画面、配音与数字人排进时间线"
            developing
            onClick={comingSoon}
          />
          <CreateCard
            icon={<FilePlus />}
            title="空白新建"
            description="从一条空时间线开始"
            developing
            onClick={comingSoon}
          />
        </CreateCards>
      </AppHomeSection>

      <AppHomeSection title="我的剪辑">
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed p-8 text-center">
          <Clapperboard className="size-8 text-muted-foreground" />
          <p className="text-muted-foreground text-sm">
            还没有剪辑项目。可以先在在线演示里做一份演示
          </p>
          <Button variant="outline" size="sm" onClick={() => openDoc(appDocUid("presentation"))}>
            去在线演示
          </Button>
        </div>
      </AppHomeSection>
    </AppHome>
  )
}
