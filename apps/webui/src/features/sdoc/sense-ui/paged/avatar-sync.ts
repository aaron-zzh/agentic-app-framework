/**
 * 数字人口型视频与画板时钟的对齐（AAF-145 12-20 修订三，纯函数）：
 * - avatarVideoTarget：视频应处的位置。offsetMs 为正时视频偏早（供应商裁掉了音频开头），视频第 0 秒对应本段第 offsetMs 毫秒，
 *   因此视频在段开始后 offsetMs 才开始播放：位置 = 本页时间 − 段开始 − offsetMs，为负时停在首帧等待；offsetMs 只在这里减一次；
 * - avatarSyncAction：按视频实际位置与目标位置的偏差决定校正方式。偏差不超过 AVATAR_DRIFT_MS 时不动（回到半阈值内恢复原速）；
 *   播放中偏差在 AVATAR_SEEK_MS 以内时微调播放速度追赶（不跳转，避免跳转本身的解码停顿造成新的滞后）；更大或暂停时直接跳转。
 *
 * @example
 * const { targetMs, waiting } = avatarVideoTarget(pageLocal, segment)
 * const action = avatarSyncAction(video.currentTime * 1000, targetMs, playing)
 *
 * @author AaronZZH & Kiro
 */

/** 允许的偏差（毫秒），约 1.5 帧；超过即校正 */
export const AVATAR_DRIFT_MS = 60
/** 播放中超过此偏差直接跳转，以内微调速度追赶 */
export const AVATAR_SEEK_MS = 300
/** 追赶时速度的最大调整幅度（±10%） */
export const AVATAR_RATE_STEP = 0.1

export interface AvatarSegmentTiming {
  startMs: number
  offsetMs: number
}

/** 视频应处的位置（毫秒，不小于 0）；waiting 为真时段已开始但视频尚未到起播时刻，停在首帧 */
export function avatarVideoTarget(
  pageLocal: number,
  segment: AvatarSegmentTiming
): { targetMs: number; waiting: boolean } {
  const expectedMs = pageLocal - segment.startMs - segment.offsetMs
  return { targetMs: Math.max(expectedMs, 0), waiting: expectedMs < 0 }
}

/** 校正方式：不动、恢复或调整播放速度、跳转 */
export type AvatarSyncAction =
  | { kind: "keep" }
  | { kind: "rate"; rate: number }
  | { kind: "seek"; toMs: number }

export function avatarSyncAction(
  videoMs: number,
  targetMs: number,
  playing: boolean
): AvatarSyncAction {
  // 正值：视频落后于时钟
  const diff = targetMs - videoMs
  const drift = Math.abs(diff)
  if (!playing) return drift > AVATAR_DRIFT_MS ? { kind: "seek", toMs: targetMs } : { kind: "keep" }
  if (drift > AVATAR_SEEK_MS) return { kind: "seek", toMs: targetMs }
  if (drift > AVATAR_DRIFT_MS) {
    // 约一秒内追平：落后 100 毫秒时快 10%
    const step = Math.min(Math.max(diff / 1000, -AVATAR_RATE_STEP), AVATAR_RATE_STEP)
    return { kind: "rate", rate: 1 + step }
  }
  if (drift <= AVATAR_DRIFT_MS / 2) return { kind: "rate", rate: 1 }
  return { kind: "keep" }
}
