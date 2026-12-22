import { describe, expect, it } from "vitest"
import type { CaptionCue, ContentLayer } from "../model/content.schema"
import type { PagedView } from "../model/paged-view.schema"
import { compilePaged, DEFAULT_TAIL_PAUSE_MS, SILENT_PAGE_MS, tailPauseOf } from "./paged-timeline"

function viewOf(pages: PagedView["pages"]): PagedView {
  return { design: { width: 1920, height: 1080 }, pages }
}

function narrationContent(cues: CaptionCue[], audioMs?: number): ContentLayer {
  return {
    root: "root",
    relations: [],
    units: {
      root: { id: "root", semantic: "section", data: {}, children: ["n1"] },
      n1: {
        id: "n1",
        semantic: "narration",
        data: {
          transcript: cues.map((cue) => cue.text).join(""),
          cues,
          timing: audioMs ? "audio" : "estimated",
          ...(audioMs
            ? {
                audio: {
                  source: "sys.file",
                  id: "9",
                  hint: { mediaType: "audio", durationMs: audioMs }
                }
              }
            : {})
        }
      }
    }
  }
}

const page = (narration?: string): PagedView["pages"][number] => ({
  id: "p1",
  background: { kind: "color", color: "#fff" },
  duration: { mode: "narration" },
  narration,
  layers: []
})

describe("compilePaged 页时长", () => {
  it("Given 最后一句没有停顿 When 编译 Then 页时长为最后一句结束 + 500 ms", () => {
    const cues = [{ id: "c1", text: "你好。", startMs: 0, endMs: 2000 }]
    const timeline = compilePaged(viewOf([page("n1")]), narrationContent(cues))
    expect(timeline.durationMs).toBe(2000 + DEFAULT_TAIL_PAUSE_MS)
  })

  it("Given 最后一句的 pauseMs When 编译 Then 用它作尾部停顿", () => {
    const cues = [{ id: "c1", text: "你好。", startMs: 0, endMs: 2000, pauseMs: 1200 }]
    expect(compilePaged(viewOf([page("n1")]), narrationContent(cues)).durationMs).toBe(3200)
  })

  it("Given 整页音频比句子长 When 编译 Then 页时长取音频时长", () => {
    const cues = [{ id: "c1", text: "你好。", startMs: 0, endMs: 2000, pauseMs: 0 }]
    expect(compilePaged(viewOf([page("n1")]), narrationContent(cues, 2600)).durationMs).toBe(2600)
  })

  it("Given 没有讲稿 When 编译 Then 为固定 5 秒；手动时长取设定值", () => {
    const content = narrationContent([])
    expect(compilePaged(viewOf([page()]), content).durationMs).toBe(SILENT_PAGE_MS)
    const manual = { ...page(), duration: { mode: "manual" as const, ms: 7000 } }
    expect(compilePaged(viewOf([manual]), content).durationMs).toBe(7000)
  })
})

describe("tailPauseOf", () => {
  it("Given 句子 When 取尾部停顿 Then 为最后一句的 pauseMs，缺省 500，没有句子为 0", () => {
    expect(tailPauseOf([])).toBe(0)
    expect(tailPauseOf([{ id: "c", text: "a", startMs: 0, endMs: 1 }])).toBe(500)
    expect(tailPauseOf([{ id: "c", text: "a", startMs: 0, endMs: 1, pauseMs: 80 }])).toBe(80)
  })
})
