import { describe, expect, it } from "vitest"
import type { SdocDocSeries, SdocDocVideo } from "../runtime/resolvers"
import {
  adjacentPlayable,
  buildQueue,
  chapterIndexAt,
  DEFAULT_VIDEO_SETTINGS,
  formatClock,
  isOlderExport,
  neighborDocs,
  normalizeVideoSettings,
  outlineTitles,
  pageSegments,
  queueIndexOf,
  sortedPages,
  stepOf,
  videoSourceOf
} from "./playlist"

function exportVideo(fileId: string, current = true): SdocDocVideo {
  return { source: "export", fileId, url: "", title: `成片 ${fileId}`, current }
}

function contentVideo(unitId: string): SdocDocVideo {
  return { source: "content", unitId, url: `/v/${unitId}.mp4`, title: unitId, current: true }
}

// 后端顺序：最新成片 → 内容视频单元 → 其余旧成片
const VIDEOS = [exportVideo("f3", false), contentVideo("u1"), contentVideo("u2"), exportVideo("f2")]

function series(items: [string, boolean, boolean?][]): SdocDocSeries {
  return {
    container: { uid: "c", title: "课程", typeName: "文件夹" },
    items: items.map(([uid, hasVideo, current]) => ({
      uid,
      title: uid,
      typeName: "演示",
      hasVideo,
      current: current ?? false
    }))
  }
}

describe("旧成片", () => {
  it("Given 多条成片 When 判断旧成片 Then 只有不是最新的导出成片是旧版本", () => {
    expect(isOlderExport(VIDEOS, exportVideo("f2"))).toBe(true)
    expect(isOlderExport(VIDEOS, exportVideo("f3"))).toBe(false)
    expect(isOlderExport(VIDEOS, contentVideo("u1"))).toBe(false)
  })
})

describe("系列邻近文档", () => {
  const s = series([
    ["a", true],
    ["b", true],
    ["x", false],
    ["me", true, true],
    ["c", false],
    ["d", true],
    ["e", true],
    ["f", true]
  ])

  it("Given 前后有无视频的文档 When 取邻近 Then 前 1 份、后 2 份，跳过没有视频的", () => {
    const { prev, next } = neighborDocs(s)
    expect(prev.map((item) => item.uid)).toEqual(["b"])
    expect(next.map((item) => item.uid)).toEqual(["d", "e"])
  })

  it("Given 指定份数 When 取邻近 Then 按份数截取，0 份为空", () => {
    expect(neighborDocs(s, 0, 1)).toEqual({
      prev: [],
      next: [expect.objectContaining({ uid: "d" })]
    })
    expect(neighborDocs(s, 5, 9).prev.map((item) => item.uid)).toEqual(["a", "b"])
  })

  it("Given 系列中没有本文档或没有系列 When 取邻近 Then 视为不在系列中", () => {
    const none = series([
      ["a", true],
      ["b", true]
    ])
    expect(neighborDocs(none)).toEqual({ prev: [], next: [] })
    expect(neighborDocs(null)).toEqual({ prev: [], next: [] })
  })

  it("Given 本文档是最后一份 When 取邻近 Then 后面为空（已看完）", () => {
    const last = series([
      ["a", true],
      ["me", true, true]
    ])
    expect(neighborDocs(last).next).toEqual([])
  })
})

describe("播放队列", () => {
  const queue = buildQueue([
    { docUid: "p", docTitle: "上一篇", videos: [contentVideo("p1")] },
    { docUid: "me", docTitle: "本文档", videos: VIDEOS },
    { docUid: "d", docTitle: "下一篇", videos: [contentVideo("x")] }
  ])

  it("Given 多份文档 When 接成队列 Then 按文档顺序，旧成片保留并标记", () => {
    expect(queue.map((item) => item.key)).toEqual([
      "p/content:p1",
      "me/export:f3",
      "me/content:u1",
      "me/content:u2",
      "me/export:f2",
      "d/content:x"
    ])
    expect(queue.map((item) => item.older)).toEqual([false, false, false, false, true, false])
  })

  it("Given 文档与视频键 When 查位置 Then 找不到为 -1", () => {
    expect(queueIndexOf(queue, "me", "content:u1")).toBe(2)
    expect(queueIndexOf(queue, "d", "content:u1")).toBe(-1)
  })

  it("Given 队列位置 When 取上一个与下一个 Then 跳过旧成片，跨文档，到头为 -1", () => {
    expect(adjacentPlayable(queue, 3, 1)).toBe(5)
    expect(adjacentPlayable(queue, 5, -1)).toBe(3)
    expect(adjacentPlayable(queue, 0, -1)).toBe(-1)
    expect(adjacentPlayable(queue, 5, 1)).toBe(-1)
    // 手动点播的旧成片：前后都从它所在位置找
    expect(adjacentPlayable(queue, 4, -1)).toBe(3)
    expect(adjacentPlayable(queue, 4, 1)).toBe(5)
    expect(adjacentPlayable(queue, -1, 1)).toBe(-1)
  })
})

describe("所在页", () => {
  const pages = [
    { index: 1, startMs: 5000 },
    { index: 0, startMs: 0 },
    { index: 2, startMs: 9000 },
    { index: 3, startMs: 12_000 }
  ]

  it("Given 播放时间 When 取所在页 Then 为起点不晚于该时间的最后一页", () => {
    expect(chapterIndexAt(pages, 6000)).toBe(1)
    expect(chapterIndexAt(pages, 0)).toBe(0)
    expect(chapterIndexAt([{ index: 0, startMs: 1000 }], 500)).toBe(-1)
  })
})

describe("分页位置与步进", () => {
  it("Given 乱序且重复的页 When 排序 Then 按起点排序并去掉重复页序", () => {
    expect(
      sortedPages([
        { index: 2, startMs: 9000 },
        { index: 0, startMs: 0 },
        { index: 1, startMs: 5000 },
        { index: 1, startMs: 6000 }
      ]).map((page) => page.index)
    ).toEqual([0, 1, 2])
    expect(sortedPages(undefined)).toEqual([])
  })

  it("Given 位移 When 换成一步 Then 超过阈值才移动", () => {
    expect(stepOf(80, 50)).toBe(1)
    expect(stepOf(-80, 50)).toBe(-1)
    expect(stepOf(20, 50)).toBe(0)
  })
})

describe("播放来源与时间", () => {
  it("Given 文件 ID 或受控地址 When 取来源 Then 为平台文件，其余为直接地址", () => {
    expect(videoSourceOf(exportVideo("9"))).toEqual({ kind: "file", id: "9" })
    expect(
      videoSourceOf({ ...contentVideo("u"), url: "/api/system/files/42/content?x=1" })
    ).toEqual({ kind: "file", id: "42" })
    expect(videoSourceOf(contentVideo("u"))).toEqual({ kind: "url", url: "/v/u.mp4" })
    expect(videoSourceOf({ ...contentVideo("u"), url: "" })).toBeNull()
  })

  it("Given 毫秒 When 格式化 Then 为 m:ss 或 h:mm:ss", () => {
    expect(formatClock(65_000)).toBe("1:05")
    expect(formatClock(3_725_000)).toBe("1:02:05")
    expect(formatClock(undefined)).toBe("--:--")
  })
})

describe("界面偏好", () => {
  it("Given 本地存的值不合法 When 校验 Then 逐项回到默认", () => {
    expect(normalizeVideoSettings(null)).toEqual(DEFAULT_VIDEO_SETTINGS)
    expect(normalizeVideoSettings({ autoplay: false, rate: 1.5, showPages: true })).toEqual({
      autoplay: false,
      rate: 1.5,
      showPages: true
    })
    // 旧版存的 mode 字段被丢弃
    expect(normalizeVideoSettings({ autoplay: false, mode: "feed", rate: 1.5 })).toEqual({
      autoplay: false,
      rate: 1.5,
      showPages: false
    })
    expect(normalizeVideoSettings({ autoplay: "yes", rate: 3, showPages: 1 })).toEqual(
      DEFAULT_VIDEO_SETTINGS
    )
  })
})

describe("分页位置段", () => {
  const pages = [
    { index: 1, startMs: 4000 },
    { index: 0, startMs: 0 },
    { index: 2, startMs: 8000 }
  ]

  it("Given 每页起点与时长 When 分段 Then 含第一页，各段首尾相接，最后一页到时长", () => {
    const segments = pageSegments(pages, 10_000)
    expect(segments.map((s) => [s.index, s.startMs, s.endMs])).toEqual([
      [0, 0, 4000],
      [1, 4000, 8000],
      [2, 8000, 10_000]
    ])
    expect(segments[0]).toMatchObject({ leftPercent: 0, widthPercent: 40 })
    expect(segments[2]).toMatchObject({ leftPercent: 80, widthPercent: 20 })
  })

  it("Given 相邻页 When 分段 Then 色调交替", () => {
    expect(pageSegments(pages, 10_000).map((s) => s.toneIndex)).toEqual([0, 1, 0])
  })

  it("Given 没有时长 When 分段 Then 最后一页取前一段的长度", () => {
    const segments = pageSegments(pages, undefined)
    expect(segments[2]?.endMs).toBe(12_000)
    expect(segments[2]?.widthPercent).toBeCloseTo(33.33, 1)
  })

  it("Given 只有一页且没有时长 When 分段 Then 占满整条", () => {
    const [only] = pageSegments([{ index: 0, startMs: 0 }], undefined)
    expect(only).toMatchObject({ endMs: 1000, leftPercent: 0, widthPercent: 100 })
  })

  it("Given 没有页 When 分段 Then 为空", () => {
    expect(pageSegments(undefined, 1000)).toEqual([])
  })

  it("Given 大纲标题 When 分段 Then 有标题的页显示标题，没有的显示页码", () => {
    const titles = outlineTitles([
      { index: 0, goal: " 认识分数 " },
      { index: 1, goal: "  " }
    ])
    const segments = pageSegments(pages, 10_000, titles)
    expect(segments.map((s) => s.label)).toEqual(["认识分数", "2", "3"])
    expect(segments[0]?.title).toBe("认识分数")
    expect(segments[1]?.title).toBeUndefined()
  })
})
