/**
 * 波形峰值（AAF-145，12-20 确认：配音轨画真实波形）：解码后的音频采样 → 固定时间桶的最小 / 最大值，
 * 绘制时再按像素重新分桶。纯函数，不依赖 Web Audio，解码与缓存由宿主负责（见 editing/use-waveform.ts）。
 *
 * @example
 * const peaks = computePeaks(mixToMono([left, right]), 48_000)
 * const { min, max } = resamplePeaks(peaks, 0, peaks.durationMs, 320)
 *
 * @author AaronZZH & Kiro
 */

/** 峰值：每桶 bucketMs 毫秒，min / max 在 [-1, 1] */
export interface Peaks {
  bucketMs: number
  min: Float32Array
  max: Float32Array
  durationMs: number
}

/** 默认每桶 10 毫秒：最大缩放（400 px/秒）时每像素 2.5 毫秒，仍够画出轮廓 */
export const PEAK_BUCKET_MS = 10

/** 多声道取平均混为单声道；没有声道时为空数组 */
export function mixToMono(channels: readonly Float32Array[]): Float32Array {
  const first = channels[0]
  if (!first) return new Float32Array(0)
  if (channels.length === 1) return first
  const length = Math.min(...channels.map((channel) => channel.length))
  const mono = new Float32Array(length)
  for (const channel of channels) {
    for (let i = 0; i < length; i++) mono[i] = (mono[i] ?? 0) + (channel[i] ?? 0) / channels.length
  }
  return mono
}

/** 采样 → 固定时间桶的峰值；最后一个桶可不满 */
export function computePeaks(
  samples: Float32Array,
  sampleRate: number,
  bucketMs: number = PEAK_BUCKET_MS
): Peaks {
  const perBucket = Math.max(1, Math.round((sampleRate * bucketMs) / 1000))
  const count = Math.ceil(samples.length / perBucket)
  const min = new Float32Array(count)
  const max = new Float32Array(count)
  for (let bucket = 0; bucket < count; bucket++) {
    const start = bucket * perBucket
    const end = Math.min(start + perBucket, samples.length)
    let lo = 0
    let hi = 0
    for (let i = start; i < end; i++) {
      const value = samples[i] ?? 0
      if (value < lo) lo = value
      if (value > hi) hi = value
    }
    min[bucket] = lo
    max[bucket] = hi
  }
  return {
    bucketMs,
    min,
    max,
    durationMs: sampleRate > 0 ? (samples.length / sampleRate) * 1000 : 0
  }
}

/**
 * 把 [fromMs, toMs) 按像素数重新分桶：每个像素取所覆盖源桶的最小与最大值（至少一个源桶）；
 * 超出音频范围的像素为 0。
 */
export function resamplePeaks(
  peaks: Peaks,
  fromMs: number,
  toMs: number,
  pixels: number
): { min: Float32Array; max: Float32Array } {
  const count = Math.max(0, Math.floor(pixels))
  const min = new Float32Array(count)
  const max = new Float32Array(count)
  if (count === 0 || toMs <= fromMs) return { min, max }
  const span = (toMs - fromMs) / count
  const buckets = peaks.min.length
  for (let px = 0; px < count; px++) {
    const a = fromMs + px * span
    const b = a + span
    const first = Math.max(0, Math.floor(a / peaks.bucketMs))
    const last = Math.min(buckets - 1, Math.max(first, Math.ceil(b / peaks.bucketMs) - 1))
    let lo = 0
    let hi = 0
    for (let i = first; i <= last; i++) {
      const bucketMin = peaks.min[i] ?? 0
      const bucketMax = peaks.max[i] ?? 0
      if (bucketMin < lo) lo = bucketMin
      if (bucketMax > hi) hi = bucketMax
    }
    min[px] = lo
    max[px] = hi
  }
  return { min, max }
}
