/**
 * 一条轨道（AAF-145 #14503）：role=listbox，片段按全片时间布局，roving tabindex（每条轨道一个停靠点，停在选中片段，没有时为第一个）；
 * 底层可画整页波形，片段之上画裁剪手柄。片段的键盘（Enter 选中、↑ / ↓ 换轨）由时间线根统一处理。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import type { KeyboardEvent, PointerEvent } from "react"
import {
  type Clip,
  type ClipHandle,
  sameSelection,
  type TimelineSelection,
  type Track
} from "../../core/timeline/model"
import { msToPx } from "../../core/timeline/zoom"
import { ClipHandleView, ClipView } from "./ClipView"
import { Waveform } from "./LevelBars"
import { type ClipDragState, handleKey } from "./use-clip-drag"

export interface TrackRowProps {
  track: Track
  trackIndex: number
  pxPerSecond: number
  offsetPx: number
  selection: TimelineSelection | null
  /** 正在播放的页（只对 highlightPlaying 的轨道生效） */
  playingPage: number | null
  /** 拖动预览中：起点不早于此时刻的片段半透明 */
  dimFromMs: number | null
  drag: ClipDragState | null
  onSelect: (clip: Clip) => void
  onLoop: (clip: Clip) => void
  onHandlePointerDown: (event: PointerEvent<HTMLDivElement>, handle: ClipHandle) => void
  onHandleKeyDown: (event: KeyboardEvent<HTMLDivElement>, handle: ClipHandle) => void
}

export function TrackRow({
  track,
  trackIndex,
  pxPerSecond,
  offsetPx,
  selection,
  playingPage,
  dimFromMs,
  drag,
  onSelect,
  onLoop,
  onHandlePointerDown,
  onHandleKeyDown
}: TrackRowProps) {
  const selectedId = track.clips.find((clip) => sameSelection(clip.target, selection))?.id
  const tabbableId = selectedId ?? track.clips[0]?.id
  return (
    <div
      role="listbox"
      aria-label={track.label}
      aria-busy={track.busy || undefined}
      data-timeline-track={trackIndex}
      className="relative border-border/60 border-b"
      style={{ height: track.heightPx }}
    >
      <div className="absolute inset-y-0" style={{ left: offsetPx, right: 0 }}>
        {track.waveforms?.map((wave) => (
          <div
            key={wave.id}
            className="absolute inset-y-0"
            style={{ left: msToPx(wave.startMs, pxPerSecond) }}
          >
            <Waveform
              peaks={wave.peaks}
              widthPx={msToPx(wave.endMs - wave.startMs, pxPerSecond)}
              heightPx={track.heightPx}
            />
          </div>
        ))}
        {track.clips.map((clip, i) => (
          <ClipView
            key={clip.id}
            clip={clip}
            pxPerSecond={pxPerSecond}
            heightPx={track.heightPx}
            selected={clip.id === selectedId}
            playing={track.highlightPlaying === true && clip.page === playingPage}
            tabbable={clip.id === tabbableId}
            dimmed={dimFromMs !== null && clip.startMs >= dimFromMs}
            firstOfPage={track.clips[i - 1]?.page !== clip.page}
            trackIndex={trackIndex}
            onSelect={onSelect}
            onLoop={onLoop}
          />
        ))}
        {track.clips.map((clip) => {
          if (!clip.handle) return null
          // 拖动中用按下时的手柄（读数的增量相对拖动前的值；预览重新投影后手柄的值已是新值）
          const dragging = drag !== null && drag.key === handleKey(clip.handle)
          return (
            <ClipHandleView
              key={`h-${clip.id}`}
              handle={dragging && drag ? drag.handle : clip.handle}
              dragValueMs={dragging && drag ? drag.valueMs : null}
              pxPerSecond={pxPerSecond}
              heightPx={track.heightPx}
              onPointerDown={onHandlePointerDown}
              onKeyDown={onHandleKeyDown}
            />
          )
        })}
      </div>
    </div>
  )
}
