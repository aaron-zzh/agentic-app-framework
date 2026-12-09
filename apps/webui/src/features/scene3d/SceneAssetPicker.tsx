"use client"

/**
 * 3D 场景资产选择器（AAF-133 #S5，D26）：列出当前工作区已解析的资产，子模型显示为"父模型 / 子模型"。
 *
 * 只负责展示与回调，当前资产由页面写入 URL `?asset=`。
 *
 * @example
 * <SceneAssetPicker assets={assets} value={assetId} onChange={setAsset} />
 *
 * @author AaronZZH & Kiro
 */

import { useId, useMemo } from "react"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import type { SceneAssetSummary } from "@/lib/api/rest/scene3d"
import { cn } from "@/lib/utils/index"

export interface SceneAssetPickerProps {
  assets: SceneAssetSummary[]
  /** 当前资产 stable_id；不在列表中时选择器显示占位文案 */
  value: string | undefined
  onChange: (stableId: string) => void
  className?: string
}

interface AssetOption {
  value: string
  label: string
}

/** 子模型的父模型在列表中时显示"父模型 / 子模型"，否则只显示自身名称。 */
function toOptions(assets: SceneAssetSummary[]): AssetOption[] {
  const names = new Map(assets.map((asset) => [asset.stableId, asset.name]))
  return assets.map((asset) => {
    const parentName = asset.parentStableId ? names.get(asset.parentStableId) : undefined
    return {
      value: asset.stableId,
      label: parentName ? `${parentName} / ${asset.name}` : asset.name
    }
  })
}

export function SceneAssetPicker({ assets, value, onChange, className }: SceneAssetPickerProps) {
  const uid = useId()
  const options = useMemo(() => toOptions(assets), [assets])
  const selected = options.some((option) => option.value === value) ? value : null

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Label htmlFor={`${uid}-asset`} className="shrink-0 text-muted-foreground text-xs">
        模型
      </Label>
      <Select
        items={options}
        value={selected}
        onValueChange={(next) => {
          if (next) onChange(next)
        }}
      >
        <SelectTrigger id={`${uid}-asset`} size="sm" className="w-56">
          <SelectValue placeholder="选择 3D 模型" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  )
}
