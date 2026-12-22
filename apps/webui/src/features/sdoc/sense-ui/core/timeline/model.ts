/**
 * 时间线的数据模型（AAF-145 #14502，纯 TS）：轨道、片段、裁剪手柄、编辑指令与选中对象。
 * 时间都是全片时间（毫秒）。轨道与片段由各类型的适配器从文档投影（如 presentation/timeline-adapter.ts），不存储；
 * 时间线组件（widgets/timeline）只认这里的结构，不认识具体文档类型。
 *
 * @example
 * const track: Track = { id: "page", label: "页", icon: "page", heightPx: 40, clips, busy: false, error: false }
 * const edit: TimelineEdit = { kind: "set-pause", page: 2, cueId: "n3-c2", valueMs: 800 }
 *
 * @author AaronZZH & Kiro
 */

import type { Peaks } from "./peaks"

/** 选中对象：页或句（页序从 0 起） */
export type TimelineSelection =
  | { kind: "page"; index: number }
  | { kind: "cue"; page: number; cueId: string }

/**
 * 本期的两种时间修改（值为修改后的绝对值，撤销时写回旧值即可）：
 * - resize-tail：有讲稿的页为尾部停顿（最后一句之后到页尾），没有讲稿的页为页时长；
 * - set-pause：某句之后的停顿，本页其后的句子整体平移。
 */
export type TimelineEdit =
  | { kind: "resize-tail"; page: number; valueMs: number }
  | { kind: "set-pause"; page: number; cueId: string; valueMs: number }

/** 手柄读数的说法：句后停顿、尾部停顿、页时长 */
export type HandleValueKind = "pause" | "tail-pause" | "duration"

/** 片段右缘的裁剪手柄 */
export interface ClipHandle {
  /** 当前值对应的指令 */
  edit: TimelineEdit
  /** 值为 0 时手柄所在的全片时刻；手柄位置 = anchorMs + edit.valueMs */
  anchorMs: number
  minMs: number
  maxMs: number
  /** 整秒吸附的原点：(位置 - 原点) 为整秒时吸上（页时长吸页开头，句停顿吸全片 0） */
  gridOriginMs: number
  valueKind: HandleValueKind
  /** 读屏用的对象名，如「第 3 页第 2 句」 */
  ariaLabel: string
}

/** 片段外观：solid 实心、estimated 虚线估算、outline 只画边框（下面有波形）、stale 斜纹过期、placeholder 虚线占位 */
export type ClipTone = "solid" | "estimated" | "outline" | "stale" | "placeholder"

/** 片段角标 */
export interface ClipBadge {
  icon: "pen" | "check" | "rotate" | "dot" | "alert"
  tone: "muted" | "success" | "warning" | "danger"
  /** 读屏与悬停文字 */
  label: string
}

export interface Clip {
  id: string
  startMs: number
  endMs: number
  /** 所在页：同一页的各轨片段对齐，↑ / ↓ 换轨时按页与播放头找片段 */
  page: number
  /** 点选时写入的选中对象 */
  target: TimelineSelection
  /** 左上角的序号（页号） */
  index?: string
  /** 片段内文字（页标题、句子） */
  label?: string
  /** 右下角读数（页时长） */
  meta?: string
  /** 读屏名，如「第 3 页，12 秒，已通过」 */
  ariaLabel: string
  tone: ClipTone
  badges?: ClipBadge[]
  /** 字刻度（全片时间）；approximate 为按字数均分的近似，画淡一些 */
  marks?: { atMs: number[]; approximate: boolean }
  /** 0～1：配音轨简易条的高度（按句子音频时长与字数之比，表现语速） */
  level?: number
  /** 涉及本片段的任务进行中 */
  busy?: boolean
  /** 涉及本片段的任务失败原因 */
  error?: string
  handle?: ClipHandle
}

/** 轨道底层的波形（如整页配音），片段画在其上 */
export interface TrackWaveform {
  id: string
  startMs: number
  endMs: number
  peaks: Peaks
}

export interface Track {
  id: string
  label: string
  icon: "page" | "transcript" | "audio" | "avatar"
  heightPx: number
  clips: Clip[]
  /** 本轨有进行中任务（轨道头转圈） */
  busy: boolean
  /** 本轨有失败任务（轨道头红点） */
  error: boolean
  /** 正在播放的片段加底色（页轨） */
  highlightPlaying?: boolean
  waveforms?: TrackWaveform[]
}

/** 投影结果：轨道、全片时长与页边界（页开头时刻，画贯穿分隔线） */
export interface TimelineData {
  tracks: Track[]
  durationMs: number
  pageStarts: number[]
}

export function sameSelection(
  a: TimelineSelection | null | undefined,
  b: TimelineSelection | null | undefined
): boolean {
  if (!a || !b) return !a && !b
  if (a.kind === "page" && b.kind === "page") return a.index === b.index
  if (a.kind === "cue" && b.kind === "cue") return a.page === b.page && a.cueId === b.cueId
  return false
}

/** 选中对象所在页 */
export function selectionPage(selection: TimelineSelection): number {
  return selection.kind === "page" ? selection.index : selection.page
}

/** 手柄当前位置（全片时刻） */
export function handlePosition(handle: ClipHandle): number {
  return handle.anchorMs + handle.edit.valueMs
}

/** 指令换成新值 */
export function withEditValue(edit: TimelineEdit, valueMs: number): TimelineEdit {
  return { ...edit, valueMs }
}
