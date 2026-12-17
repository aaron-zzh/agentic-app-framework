/**
 * 录制视频模块 sdoc.presentation-record（录制插件，浮层）：收到命令 presentation.record 时打开录制对话框。
 * 选数字人（默认为助理关联的数字人）与焦点画板中的演示，提交后端录制任务：后端逐帧渲染分页画面，
 * 混入配音并叠加数字人视频合成 MP4（见 docs/design/sdoc/presentation.md「录制与视频导出」）。
 * 后端录制与数字人出片尚未接入，提交按钮不可用并说明原因。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Clapperboard } from "lucide-react"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { useDigitalHumans } from "@/lib/api/rest/digital-human"
import { isOfType, SDOC_TYPE_CODES } from "../runtime/doc-types"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { useFocusedDoc } from "../workspace/use-focused-doc"
import { pickPresenter } from "./use-presenter"

export function RecordDialog() {
  const { commands } = useSdocRuntime()
  const [open, setOpen] = useState(false)
  const { data } = useDigitalHumans({ pageNo: 1, pageSize: 50 })
  const humans = (data?.list ?? []).filter((item) => item.status === "active")
  const [chosen, setChosen] = useState<number>()
  const { doc } = useFocusedDoc()
  const isPresentation = isOfType(doc, SDOC_TYPE_CODES.presentation)
  const digitalHumanId = chosen ?? pickPresenter(data?.list)?.id

  useEffect(
    () =>
      commands.subscribe(({ type }) => {
        if (type === "presentation.record") setOpen(true)
      }),
    [commands]
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>录制视频</DialogTitle>
          <DialogDescription>
            把焦点画板中的演示录制成视频：后端逐帧渲染 PDF
            页与字幕，混入配音，并在右下角叠加数字人讲解。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p>
            演示：
            {isPresentation ? (
              <span className="font-medium">{doc?.title}</span>
            ) : (
              <span className="text-muted-foreground">焦点画板没有打开演示</span>
            )}
          </p>
          <div className="space-y-1.5">
            <p>数字人：</p>
            {humans.length === 0 ? (
              <p className="text-muted-foreground">还没有可用的数字人</p>
            ) : (
              <ul className="grid grid-cols-3 gap-2">
                {humans.map((human) => (
                  <li key={human.id}>
                    <button
                      type="button"
                      aria-pressed={human.id === digitalHumanId}
                      onClick={() => setChosen(human.id)}
                      className="flex w-full flex-col items-center gap-1 rounded-lg border p-2 aria-pressed:border-primary aria-pressed:bg-accent"
                    >
                      <span
                        className="size-12 rounded-full bg-center bg-cover bg-muted"
                        style={{ backgroundImage: `url(${JSON.stringify(human.avatarImageUrl)})` }}
                      />
                      <span className="w-full truncate text-xs">{human.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="rounded-md bg-muted px-3 py-2 text-muted-foreground text-xs">
            后端录制任务与数字人出片尚未接入（AAF-139）。接入后在这里提交并查看进度、播放与下载结果。
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            关闭
          </Button>
          <Button disabled>
            <Clapperboard className="size-4" />
            提交录制（待接入）
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
