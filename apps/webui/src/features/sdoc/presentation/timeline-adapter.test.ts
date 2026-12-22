import { describe, expect, it } from "vitest"
import type { SdocJob } from "../runtime/resolvers"
import type { CaptionCue, ContentLayer, NarrationData } from "../sense-ui/core/model/content.schema"
import type { PagedView } from "../sense-ui/core/model/paged-view.schema"
import { compilePaged } from "../sense-ui/core/timeline/paged-timeline"
import {
  applyTimelineEdit,
  currentEdit,
  inspectCue,
  inspectPageTiming,
  presentationTracks,
  staleAudioPages,
  TRACK_IDS
} from "./timeline-adapter"

const CUES: CaptionCue[] = [
  {
    id: "n1-c1",
    text: "第一句。",
    startMs: 0,
    endMs: 1000,
    pauseMs: 200,
    words: [
      { text: "第", beginIndex: 0, endIndex: 1, startMs: 0, endMs: 300 },
      { text: "一句。", beginIndex: 1, endIndex: 4, startMs: 300, endMs: 1000 }
    ]
  },
  { id: "n1-c2", text: "第二句。", startMs: 1200, endMs: 2400 }
]

function narration(patch: Partial<NarrationData> = {}): NarrationData {
  return { transcript: "第一句。第二句。", cues: CUES, timing: "audio", ...patch }
}

function contentOf(data: NarrationData): ContentLayer {
  return {
    root: "root",
    relations: [],
    units: {
      root: { id: "root", semantic: "section", data: {}, children: ["n1"] },
      n1: { id: "n1", semantic: "narration", data: { ...data } }
    }
  }
}

const VIEW: PagedView = {
  design: { width: 1920, height: 1080 },
  pages: [
    {
      id: "p1",
      background: { kind: "color", color: "#fff" },
      duration: { mode: "narration" },
      narration: "n1",
      layers: []
    },
    {
      id: "p2",
      background: { kind: "color", color: "#fff" },
      duration: { mode: "narration" },
      layers: []
    }
  ]
}

function narrationOf(content: ContentLayer): NarrationData {
  return content.units.n1?.data as unknown as NarrationData
}

describe("presentationTracks", () => {
  const content = contentOf(narration())
  const timeline = compilePaged(VIEW, content)

  it("Given 两页演示 When 投影 Then 页轨每页一个片段、讲稿与配音轨每句一个，无讲稿页有占位", () => {
    const data = presentationTracks({
      docUid: "d1",
      content,
      view: VIEW,
      timeline,
      jobs: [],
      avatarEnabled: false,
      editable: true
    })
    expect(data.tracks.map((track) => track.id)).toEqual([
      TRACK_IDS.page,
      TRACK_IDS.transcript,
      TRACK_IDS.audio
    ])
    const [pages, cues, audio] = data.tracks
    expect(pages?.clips.map((clip) => [clip.startMs, clip.endMs])).toEqual([
      [0, 2900],
      [2900, 7900]
    ])
    expect(cues?.clips.map((clip) => clip.tone)).toEqual(["solid", "solid", "placeholder"])
    expect(audio?.clips).toHaveLength(2)
    expect(data.pageStarts).toEqual([2900])
  })

  it("Given 编辑模式 When 投影 Then 非末句有停顿手柄，页尾手柄改尾部停顿或页时长", () => {
    const data = presentationTracks({
      docUid: "d1",
      content,
      view: VIEW,
      timeline,
      jobs: [],
      avatarEnabled: false,
      editable: true
    })
    const [pages, cues] = data.tracks
    expect(cues?.clips[0]?.handle).toMatchObject({
      edit: { kind: "set-pause", cueId: "n1-c1", valueMs: 200 },
      anchorMs: 1000
    })
    expect(cues?.clips[1]?.handle).toBeUndefined()
    expect(pages?.clips[0]?.handle).toMatchObject({
      edit: { kind: "resize-tail", page: 0, valueMs: 500 },
      valueKind: "tail-pause",
      anchorMs: 2400
    })
    expect(pages?.clips[1]?.handle).toMatchObject({
      edit: { kind: "resize-tail", page: 1, valueMs: 5000 },
      valueKind: "duration"
    })
  })

  it("Given 本页配音任务进行中 When 投影 Then 配音轨忙碌且本页没有手柄", () => {
    const job = {
      uid: "j1",
      kind: "NARRATION",
      status: "RUNNING",
      progress: 10,
      createdAt: "2026-12-20T00:00:00Z",
      input: { pages: [0] },
      targetDoc: { uid: "d1" }
    } as unknown as SdocJob
    const data = presentationTracks({
      docUid: "d1",
      content,
      view: VIEW,
      timeline,
      jobs: [job],
      avatarEnabled: false,
      editable: true
    })
    const [pages, cues, audio] = data.tracks
    expect(audio?.busy).toBe(true)
    expect(cues?.busy).toBe(false)
    expect(pages?.clips[0]?.handle).toBeUndefined()
    expect(cues?.clips[0]?.handle).toBeUndefined()
  })

  it("Given 浏览模式或开启数字人 When 投影 Then 无手柄；数字人轨按段", () => {
    const withAvatar = contentOf(
      narration({
        avatar: {
          digitalHumanId: 1,
          audioHash: "h",
          stale: true,
          segments: [
            {
              video: { source: "url", id: "https://x/v.mp4", hint: { mediaType: "video" } },
              startMs: 0,
              endMs: 2400,
              offsetMs: 0
            }
          ]
        }
      })
    )
    const data = presentationTracks({
      docUid: "d1",
      content: withAvatar,
      view: VIEW,
      timeline: compilePaged(VIEW, withAvatar),
      jobs: [],
      avatarEnabled: true,
      editable: false
    })
    expect(data.tracks.at(-1)?.clips.map((clip) => clip.tone)).toEqual(["stale"])
    expect(data.tracks[0]?.clips[0]?.handle).toBeUndefined()
  })
})

describe("applyTimelineEdit", () => {
  it("Given 已配音的页 When 改句间停顿 Then 其后句子与字级时间平移并置配音待更新", () => {
    const content = contentOf(narration())
    const change = applyTimelineEdit(content, VIEW, {
      kind: "set-pause",
      page: 0,
      cueId: "n1-c1",
      valueMs: 700
    })
    const data = narrationOf(change?.content ?? content)
    expect(data.cues[0]?.pauseMs).toBe(700)
    expect(data.cues[1]).toMatchObject({ startMs: 1700, endMs: 2900 })
    expect(data.audioStale).toBe(true)
    expect(staleAudioPages(change?.content ?? content, VIEW)).toEqual([0])
  })

  it("Given 未配音的页 When 改句间停顿 Then 不置配音待更新", () => {
    const content = contentOf(narration({ timing: "estimated" }))
    const change = applyTimelineEdit(content, VIEW, {
      kind: "set-pause",
      page: 0,
      cueId: "n1-c1",
      valueMs: 0
    })
    const data = narrationOf(change?.content ?? content)
    expect(data.cues[1]?.startMs).toBe(1000)
    expect(data.audioStale).toBeUndefined()
  })

  it("Given 有讲稿的页 When 改页尾 Then 只改末句 pauseMs，不置配音待更新，超出范围截断", () => {
    const content = contentOf(narration())
    const change = applyTimelineEdit(content, VIEW, {
      kind: "resize-tail",
      page: 0,
      valueMs: 20_000
    })
    const data = narrationOf(change?.content ?? content)
    expect(data.cues[1]?.pauseMs).toBe(10_000)
    expect(data.audioStale).toBeUndefined()
    expect(change?.view).toBeUndefined()
  })

  it("Given 没有讲稿的页 When 改页尾 Then 写视图层固定时长", () => {
    const content = contentOf(narration())
    const change = applyTimelineEdit(content, VIEW, { kind: "resize-tail", page: 1, valueMs: 8000 })
    expect(change?.view?.pages[1]?.duration).toEqual({ mode: "manual", ms: 8000 })
    expect(change?.content).toBeUndefined()
  })

  it("Given 不存在的句 When 修改 Then 为 null", () => {
    const content = contentOf(narration())
    expect(
      applyTimelineEdit(content, VIEW, { kind: "set-pause", page: 0, cueId: "x", valueMs: 1 })
    ).toBeNull()
  })
})

describe("inspect 与 currentEdit", () => {
  const content = contentOf(narration())
  const timeline = compilePaged(VIEW, content)

  it("Given 页 When 查看时长 Then 有讲稿给尾部停顿，没有讲稿给固定时长", () => {
    expect(inspectPageTiming(VIEW, timeline, 0)).toMatchObject({
      durationMs: 2900,
      tail: { valueMs: 500 },
      fixed: null
    })
    expect(inspectPageTiming(VIEW, timeline, 1)).toMatchObject({
      tail: null,
      fixed: { valueMs: 5000 }
    })
  })

  it("Given 句 When 查看 Then 给出停顿与是否末句", () => {
    expect(inspectCue(content, timeline, 0, "n1-c1")).toMatchObject({
      index: 0,
      isLast: false,
      pauseMs: 200
    })
    expect(inspectCue(content, timeline, 0, "n1-c2")).toMatchObject({ isLast: true, pauseMs: 500 })
  })

  it("Given 指令 When 取当前值 Then 为文档中的旧值", () => {
    expect(
      currentEdit(content, VIEW, timeline, {
        kind: "set-pause",
        page: 0,
        cueId: "n1-c1",
        valueMs: 900
      })
    ).toMatchObject({ valueMs: 200 })
    expect(
      currentEdit(content, VIEW, timeline, { kind: "resize-tail", page: 1, valueMs: 1 })
    ).toMatchObject({ valueMs: 5000 })
  })
})
