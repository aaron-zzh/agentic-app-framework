/**
 * 画板「更多」菜单中的视频设置（AAF-148，当前视图为视频时显示）：连播、倍速、显示分页位置。
 * 都是本人的界面偏好，存本地（video-settings-store），不写进文档。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Gauge, ListOrdered, Repeat } from "lucide-react"
import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from "@/components/ui/dropdown-menu"
import { VIDEO_RATES } from "./playlist"
import { useVideoSettingsStore } from "./video-settings-store"

export function VideoSettingsMenu() {
  const { autoplay, rate, showPages, setAutoplay, setRate, setShowPages } = useVideoSettingsStore()
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>视频</DropdownMenuLabel>
      <DropdownMenuCheckboxItem
        checked={autoplay}
        onCheckedChange={(checked: boolean) => setAutoplay(checked)}
      >
        <Repeat className="size-4" />
        连播
      </DropdownMenuCheckboxItem>
      <DropdownMenuCheckboxItem
        checked={showPages}
        onCheckedChange={(checked: boolean) => setShowPages(checked)}
      >
        <ListOrdered className="size-4" />
        显示分页位置
      </DropdownMenuCheckboxItem>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Gauge className="size-4" />
          倍速 {rate}×
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-32">
          <DropdownMenuRadioGroup
            value={String(rate)}
            onValueChange={(value: string) => setRate(Number(value))}
          >
            {VIDEO_RATES.map((item) => (
              <DropdownMenuRadioItem key={item} value={String(item)}>
                {item}×
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </DropdownMenuGroup>
  )
}
