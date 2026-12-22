/**
 * 时间线的时间文字（AAF-145 #14502）：「分:秒.十分之一秒」显示与输入解析、刻度标签、秒数读数。
 *
 * @example
 * formatClock(12_300) // "0:12.3"
 * parseClock("1:05") // 65_000
 * formatTick(5_000, 1_000) // "0:05"
 *
 * @author AaronZZH & Kiro
 */

/** 「0:12.3」：分:秒.十分之一秒（向下取到 100 毫秒） */
export function formatClock(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100)
  const minutes = Math.floor(tenths / 600)
  const seconds = Math.floor((tenths % 600) / 10)
  return `${minutes}:${String(seconds).padStart(2, "0")}.${tenths % 10}`
}

/** 刻度标签：间隔不足 1 秒时带十分之一秒（「0:05.5」），否则「0:05」 */
export function formatTick(ms: number, stepMs: number): string {
  if (stepMs < 1000) return formatClock(ms)
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

/** 秒数读数：「40.2」（保留 digits 位小数） */
export function formatSeconds(ms: number, digits = 1): string {
  return (ms / 1000).toFixed(digits)
}

/**
 * 解析输入的时刻：「1:05」「1:05.5」「65」「65.5」「0:12.3」；不合法时为 null。
 * 分与秒都可省略前导零，秒不得 ≥ 60（有分时）。
 */
export function parseClock(text: string): number | null {
  const trimmed = text.trim()
  const withMinutes = /^(\d+):(\d{1,2})(?:\.(\d+))?$/.exec(trimmed)
  if (withMinutes) {
    const minutes = Number(withMinutes[1])
    const seconds = Number(withMinutes[2])
    if (seconds >= 60) return null
    const fraction = withMinutes[3] ? Number(`0.${withMinutes[3]}`) : 0
    return Math.round((minutes * 60 + seconds + fraction) * 1000)
  }
  const secondsOnly = /^(\d+)(?:\.(\d+))?$/.exec(trimmed)
  if (secondsOnly) {
    const fraction = secondsOnly[2] ? Number(`0.${secondsOnly[2]}`) : 0
    return Math.round((Number(secondsOnly[1]) + fraction) * 1000)
  }
  return null
}
