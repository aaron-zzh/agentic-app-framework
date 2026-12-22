import { describe, expect, it } from "vitest"
import { AVATAR_RATE_STEP, avatarSyncAction, avatarVideoTarget } from "./avatar-sync"

describe("数字人视频目标位置", () => {
  const segment = { startMs: 1000, offsetMs: 180 }

  it("Given offsetMs 为正 When 段开始后不足 offsetMs Then 停在首帧等待", () => {
    expect(avatarVideoTarget(1000, segment)).toEqual({ targetMs: 0, waiting: true })
    expect(avatarVideoTarget(1179, segment)).toEqual({ targetMs: 0, waiting: true })
  })

  it("Given offsetMs 为正 When 段开始后超过 offsetMs Then 位置只减一次 offsetMs", () => {
    expect(avatarVideoTarget(1180, segment)).toEqual({ targetMs: 0, waiting: false })
    expect(avatarVideoTarget(3000, segment)).toEqual({ targetMs: 1820, waiting: false })
  })

  it("Given offsetMs 为负 When 段开始 Then 视频从 |offsetMs| 处开始", () => {
    expect(avatarVideoTarget(1000, { startMs: 1000, offsetMs: -120 })).toEqual({
      targetMs: 120,
      waiting: false
    })
  })
})

describe("数字人视频校正方式", () => {
  it("Given 偏差在 60 毫秒内 When 播放 Then 不跳转", () => {
    expect(avatarSyncAction(1000, 1050, true)).toEqual({ kind: "keep" })
    expect(avatarSyncAction(1000, 1020, true)).toEqual({ kind: "rate", rate: 1 })
  })

  it("Given 播放中落后 100 毫秒 When 校正 Then 加快播放追赶", () => {
    expect(avatarSyncAction(1000, 1100, true)).toEqual({ kind: "rate", rate: 1.1 })
    expect(avatarSyncAction(1100, 1000, true)).toEqual({ kind: "rate", rate: 0.9 })
  })

  it("Given 速度调整幅度 When 偏差接近跳转阈值 Then 不超过上限", () => {
    const action = avatarSyncAction(1000, 1290, true)
    expect(action).toEqual({ kind: "rate", rate: 1 + AVATAR_RATE_STEP })
  })

  it("Given 偏差超过 300 毫秒或已暂停 When 校正 Then 直接跳转", () => {
    expect(avatarSyncAction(1000, 1400, true)).toEqual({ kind: "seek", toMs: 1400 })
    expect(avatarSyncAction(1000, 1100, false)).toEqual({ kind: "seek", toMs: 1100 })
    expect(avatarSyncAction(1000, 1040, false)).toEqual({ kind: "keep" })
  })
})
