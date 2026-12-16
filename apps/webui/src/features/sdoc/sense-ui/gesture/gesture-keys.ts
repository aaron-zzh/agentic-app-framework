/**
 * 手势键与名称：手势控制工具、画板与视图定义共用的手势词表（不依赖 MediaPipe，可在任何地方引用）。
 * 视图定义文档的 gestures 用这些键声明「手势 → 指令」。
 *
 * @author AaronZZH & Kiro
 */

export const GESTURE_LABELS = {
  "swipe-left": "向左挥",
  "swipe-right": "向右挥",
  "closed-fist": "握拳",
  "open-palm": "张开手掌",
  "pointing-up": "食指向上",
  "thumb-up": "拇指向上",
  "thumb-down": "拇指向下",
  victory: "比 V",
  "i-love-you": "比「爱你」"
} as const

export type GestureKey = keyof typeof GESTURE_LABELS

export function isGestureKey(value: unknown): value is GestureKey {
  return typeof value === "string" && Object.hasOwn(GESTURE_LABELS, value)
}
