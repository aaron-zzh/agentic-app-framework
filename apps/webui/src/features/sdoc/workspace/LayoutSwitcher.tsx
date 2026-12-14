/**
 * 工作区布局切换：单栏、左右、三栏、上二下三。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Columns2, Columns3, LayoutGrid, Square } from "lucide-react"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useWorkspaceStore, type WorkspaceLayout } from "./workspace-store"

const OPTIONS: { value: WorkspaceLayout; label: string; Icon: typeof Square }[] = [
  { value: "single", label: "单栏", Icon: Square },
  { value: "split", label: "左右", Icon: Columns2 },
  { value: "triple", label: "三栏", Icon: Columns3 },
  { value: "twoThree", label: "上二下三", Icon: LayoutGrid }
]

export function LayoutSwitcher() {
  const layout = useWorkspaceStore((s) => s.layout)
  const setLayout = useWorkspaceStore((s) => s.setLayout)

  return (
    <ToggleGroup
      size="sm"
      value={[layout]}
      onValueChange={(values: string[]) => {
        const next = values.find((item) => item !== layout) ?? values.at(-1)
        if (next) setLayout(next as WorkspaceLayout)
      }}
      aria-label="工作区布局"
    >
      {OPTIONS.map(({ value, label, Icon }) => (
        <Tooltip key={value}>
          <TooltipTrigger render={<ToggleGroupItem value={value} aria-label={label} />}>
            <Icon className="size-4" />
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
  )
}
