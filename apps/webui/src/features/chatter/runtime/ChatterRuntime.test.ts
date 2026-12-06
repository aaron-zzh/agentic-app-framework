/**
 * ChatterRuntime 纯状态单元测试
 * @author AaronZZH & Kiro
 */

import { describe, expect, it } from "vitest"
import { type ChatterTarget, DEFAULT_TASK_MODEL_SELECTION } from "@/features/chatter/types"
import { aigcToolkit } from "@/features/livechat/enhance/AigcGenerateToolUI"
import {
  buildChatterForwardedProps,
  buildChatterState,
  buildChatterToolkit,
  DEFAULT_CHATTER_THREAD_STORAGE_KEY,
  resolveChatterAguiPath,
  resolveChatterThreadStorageKey
} from "./chatter-runtime-state"
import { renderUiBlockToolkit } from "./ui-block/render-ui-block-toolkit"

const aiTarget: ChatterTarget = { type: "ai" }

describe("Chatter 任务模型 forwardedProps", () => {
  it("默认任务模型选择应为 AUTO", () => {
    expect(DEFAULT_TASK_MODEL_SELECTION).toEqual({ mode: "AUTO" })
  })

  it("普通 AI AUTO 应由后端解析默认 Assistant 且不伪造 modelId", () => {
    const props = buildChatterForwardedProps({
      scope: "global",
      target: aiTarget,
      taskModelSelection: DEFAULT_TASK_MODEL_SELECTION
    })

    expect(props).toMatchObject({
      taskModelSelection: { mode: "AUTO" }
    })
    expect(props).not.toHaveProperty("assistantId")
    expect(props).not.toHaveProperty("modelId")
  })

  it("EXPLICIT 应在 taskModelSelection 中发送业务 modelId", () => {
    const props = buildChatterForwardedProps({
      scope: "global",
      target: aiTarget,
      taskModelSelection: { mode: "EXPLICIT", modelId: "qwen-plus" }
    })

    expect(props).toMatchObject({
      taskModelSelection: { mode: "EXPLICIT", modelId: "qwen-plus" }
    })
    expect(props).not.toHaveProperty("assistantId")
  })

  it("Kiro 场景不应注入 Assistant 调用参数", () => {
    const props = buildChatterForwardedProps({
      scope: "global",
      target: { type: "kiro" }
    })

    expect(props).not.toHaveProperty("assistantId")
    expect(props).not.toHaveProperty("taskModelSelection")
  })
})

describe("Chatter 线程共享状态", () => {
  it("state 只承载页面感知上下文，不含调用参数", () => {
    const state = buildChatterState({
      currentPageId: "studio.home",
      pageConfig: { preset: "creative" }
    })

    expect(state).toEqual({ pageId: "studio.home", preset: "creative" })
    expect(state).not.toHaveProperty("assistantId")
    expect(state).not.toHaveProperty("taskModelSelection")
    expect(state).not.toHaveProperty("mode")
  })
})

describe("Chatter 线程存储 key 与 toolkit（AAF-130 #13010）", () => {
  it("不传线程存储 key 时沿用默认 key", () => {
    expect(resolveChatterThreadStorageKey()).toBe("aaf:chatter-thread-id")
    expect(DEFAULT_CHATTER_THREAD_STORAGE_KEY).toBe("aaf:chatter-thread-id")
  })

  it("传入独立线程存储 key 时替代默认 key", () => {
    expect(resolveChatterThreadStorageKey("aaf:scene3d-thread-id")).toBe("aaf:scene3d-thread-id")
  })

  it("不传 toolkit 时只包含默认 toolkit", () => {
    expect(Object.keys(buildChatterToolkit()).sort()).toEqual(
      Object.keys({ ...aigcToolkit, ...renderUiBlockToolkit }).sort()
    )
  })

  it("传入 toolkit 时与默认 toolkit 合并", () => {
    const render = () => null
    const merged = buildChatterToolkit({ scene_control: { type: "backend", render } })

    expect(merged.scene_control).toEqual({ type: "backend", render })
    expect(merged.render_ui_block).toBe(renderUiBlockToolkit.render_ui_block)
    expect(merged.generate_image).toBe(aigcToolkit.generate_image)
  })
})

describe("Chatter AG-UI 路径", () => {
  it("AI 统一复用 /agui/run", () => {
    expect(resolveChatterAguiPath(aiTarget)).toBe("/agui/run")
  })

  it("AI 不保留按角色区分的匿名路径", () => {
    expect(resolveChatterAguiPath({ type: "ai", agentRole: "customer-service" })).toBe("/agui/run")
  })
})
