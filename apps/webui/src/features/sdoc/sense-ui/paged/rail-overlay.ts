/**
 * 预览轨道浮层的显隐（AAF-145 12-20 修订三；AAF-148 视频视图共用）：
 * 打开后，播放时隐藏；暂停时指针在舞台底部附近活动即显示，停顿 RAIL_IDLE_MS 后隐藏；
 * 指针停在浮层上或键盘焦点在浮层内时一直显示（点击带来的焦点不算，只认 :focus-visible）。打开或暂停时先显示一次。
 *
 * @example
 * const rail = useRailOverlay(open && mode === "overlay", playing)
 * <div onPointerMove={rail.onStagePointerMove}>
 *   <div {...rail.overlayProps} inert={!rail.visible} />
 * </div>
 *
 * @author AaronZZH & Kiro
 */

import { useIdleReveal } from "./idle-reveal"

/** 浮层：指针离开后多久自动隐藏 */
const RAIL_IDLE_MS = 3000
/** 浮层：指针离舞台底边多近时唤起（屏幕像素，略高于浮层） */
const RAIL_NEAR_PX = 220

export function useRailOverlay(open: boolean, playing: boolean) {
  const reveal = useIdleReveal(open && !playing, RAIL_IDLE_MS)
  // 舞台上的指针移动：靠近底边时唤起
  const onStagePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!open || playing) return
    if (e.clientY >= e.currentTarget.getBoundingClientRect().bottom - RAIL_NEAR_PX) reveal.wake()
  }
  return {
    visible: reveal.visible,
    onStagePointerMove,
    overlayProps: reveal.overlayProps
  }
}
