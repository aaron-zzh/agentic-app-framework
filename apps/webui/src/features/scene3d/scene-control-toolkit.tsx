"use client"

/**
 * scene_control 工具的 tool-call 渲染器（AAF-130 #13011）。
 *
 * 只由 3D 场景页面经 `useChatterPageSession({ toolkit: sceneControlToolkit })` 登记到全局 Chatter，其他页面不注册。
 * render 只渲染指令卡片，执行逻辑在卡片的 useEffect 中。
 *
 * @example
 * useChatterPageSession({ agentSkill: "system.skill.scene-3d-control", threadStorageKey: "aaf:scene3d-thread-id", toolkit: sceneControlToolkit })
 *
 * @author AaronZZH & Kiro
 */

import { defineToolkit } from "@assistant-ui/react"
import { SceneControlCard, type SceneControlCardProps } from "./SceneControlCard"

const renderSceneControl = ({ toolCallId, args, result, isError }: SceneControlCardProps) => (
  <SceneControlCard toolCallId={toolCallId} args={args} result={result} isError={isError} />
)

export const sceneControlToolkit = defineToolkit({
  scene_control: { type: "backend", render: renderSceneControl }
})
