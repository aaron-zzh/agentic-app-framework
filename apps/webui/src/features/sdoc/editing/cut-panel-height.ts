/**
 * 剪辑时监控区（底栏）的目标高度（AAF-145 12-20 修订）：按时间线内容求和——页签头 + 时间线工具栏 + 时间尺 + 可见轨道
 * （页、讲稿、配音三条，课程设定开启数字人时加数字人轨道）+ 每条轨道的分隔线 + 横向滚动条余量。
 * 返回值未按可用高度收紧，由外壳布局应用时收紧（CockpitLayout）。
 *
 * @example
 * cutPanelHeight(false) // 三条轨道
 * cutPanelHeight(true)  // 四条轨道
 *
 * @author AaronZZH & Kiro
 */

import { TRACK_HEIGHTS } from "../presentation/timeline-adapter"
import { RULER_HEIGHT_PX } from "../sense-ui/widgets/timeline/TimeRuler"

/** 监控区页签头（h-9） */
const TAB_HEADER_PX = 36
/** 时间线工具栏（h-9） */
const TOOLBAR_PX = 36
/** 横向滚动条与下边距余量 */
const SCROLLBAR_PX = 14

export function cutPanelHeight(avatarEnabled: boolean): number {
  const tracks = [
    TRACK_HEIGHTS.page,
    TRACK_HEIGHTS.transcript,
    TRACK_HEIGHTS.audio,
    ...(avatarEnabled ? [TRACK_HEIGHTS.avatar] : [])
  ]
  const tracksPx = tracks.reduce((sum, height) => sum + height + 1, 0)
  return TAB_HEADER_PX + TOOLBAR_PX + RULER_HEIGHT_PX + tracksPx + SCROLLBAR_PX
}
