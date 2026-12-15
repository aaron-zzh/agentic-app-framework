/**
 * 容器组件 sense.hud：座舱大屏版式，布局同 Studio 首页。center 槽铺满背景，left、right 槽为两侧浮动的卡片栏。
 * 由组件树渲染，充满所在画板（画板内容区为相对定位）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  HOME_LEFT_PANEL_WIDTH,
  HOME_PANEL_GAP,
  HOME_RIGHT_PANEL_WIDTH
} from "@/features/studio/home/cockpit-dimensions"
import type { WidgetComponentProps } from "../runtime/widget-registry"

/** 右栏底部为外壳的助理浮动按钮（48px）让出的高度 */
const ASSISTANT_BUTTON_CLEARANCE = 48 + HOME_PANEL_GAP

export function HudLayout({ slots }: WidgetComponentProps) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_50%_45%,rgba(79,70,229,0.22),rgba(2,6,23,0.96)_65%)]">
      {/* 四周暗角，画在背景之下 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 shadow-[inset_0_0_160px_40px_rgba(2,6,23,0.85)]"
      />
      <div className="absolute inset-0">{slots.center}</div>

      {slots.left && (
        <div
          className="absolute z-20 flex flex-col gap-3 overflow-y-auto"
          style={{
            top: HOME_PANEL_GAP,
            bottom: HOME_PANEL_GAP,
            left: HOME_PANEL_GAP,
            width: HOME_LEFT_PANEL_WIDTH
          }}
        >
          {slots.left}
        </div>
      )}

      {slots.right && (
        <div
          className="absolute z-20 flex flex-col gap-3 overflow-y-auto"
          style={{
            top: HOME_PANEL_GAP,
            bottom: HOME_PANEL_GAP + ASSISTANT_BUTTON_CLEARANCE,
            right: HOME_PANEL_GAP,
            width: HOME_RIGHT_PANEL_WIDTH
          }}
        >
          {slots.right}
        </div>
      )}
    </div>
  )
}
