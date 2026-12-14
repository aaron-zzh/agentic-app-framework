/**
 * 收起把手：贴在某个区域边缘的小标签，点击切换该区域收起与展开。
 * - placement="below"：挂在区域下沿外侧（如顶栏下沿），默认在右半部分正中（3/4 处），避开页面正中的控件；
 * - placement="above"：贴在容器底边内侧（如底栏收起后留在主区域底部），默认居中。
 * 收起时用主题色描边和光晕提示可展开，不加动画；展开时弱化为普通把手。
 * 位置可用 className 覆盖。
 *
 * @example
 * <CollapseHandle collapsed={collapsed} onToggle={toggle} expandLabel="展开顶栏" collapseLabel="收起顶栏" />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronDown } from "lucide-react"
import type React from "react"
import { cn } from "@/lib/utils/index"

interface CollapseHandleProps {
  collapsed: boolean
  onToggle: () => void
  expandLabel: string
  collapseLabel: string
  placement?: "below" | "above"
  /** 替换默认的箭头图标 */
  icon?: React.ReactNode
  /** 在把手右上角显示提示圆点（如有进行中的任务） */
  dot?: boolean
  className?: string
}

export function CollapseHandle({
  collapsed,
  onToggle,
  expandLabel,
  collapseLabel,
  placement = "below",
  icon,
  dot = false,
  className
}: CollapseHandleProps) {
  const label = collapsed ? expandLabel : collapseLabel
  const below = placement === "below"
  // 箭头指向展开方向：下沿把手收起时朝下，底边把手收起时朝上
  const pointsDown = below ? collapsed : !collapsed

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-expanded={!collapsed}
      title={label}
      className={cn(
        "absolute z-30 flex h-3.5 w-14 -translate-x-1/2 items-center justify-center",
        "border-[0.5px] outline-none backdrop-blur-md transition-all duration-200",
        "hover:h-4 focus-visible:ring-2 focus-visible:ring-primary",
        below
          ? "top-full left-3/4 rounded-b-lg border-t-0"
          : "bottom-0 left-1/2 rounded-t-lg border-b-0",
        collapsed
          ? "border-primary/25 bg-primary/15 text-primary shadow-[0_4px_14px_-2px_color-mix(in_oklch,var(--color-primary)_60%,transparent)] hover:bg-primary/25"
          : "border-foreground/10 bg-background/80 text-muted-foreground shadow-sm hover:text-foreground",
        className
      )}
    >
      {icon ?? (
        <ChevronDown
          className={cn("size-3 transition-transform duration-200", !pointsDown && "rotate-180")}
        />
      )}
      {dot && (
        <span className="absolute -top-1 -right-1 size-2 rounded-full bg-primary ring-2 ring-background" />
      )}
    </button>
  )
}
