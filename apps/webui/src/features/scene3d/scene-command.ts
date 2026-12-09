/**
 * scene_control 工具结果的前端复核（AAF-130 #13011）。
 *
 * 后端 `SceneControlTool` 已按资产组装的场景清单严格校验并输出指令 JSON（无值字段省略）；
 * 前端仍独立用 zod 复核结构与动作所需参数，复核不通过的结果一律不执行。
 *
 * @example
 * const command = parseSceneCommand(result)
 * if (command) useSceneStore.getState().applyCommand(toolCallId, command)
 *
 * @author AaronZZH & Kiro
 */

import { z } from "zod"

export const SCENE_ACTIONS = [
  "PLAY_ANIMATION",
  "SET_EXPRESSION",
  "HIGHLIGHT",
  "FOCUS",
  "SET_VISIBLE",
  "SET_MATERIAL",
  "RESET"
] as const

export type SceneAction = (typeof SCENE_ACTIONS)[number]

const nonEmpty = z.string().min(1)
const targetsSchema = z.array(nonEmpty).min(1)

const base = {
  type: z.literal("scene_control"),
  assetId: nonEmpty
}

/** 按动作区分的指令结构：每个动作只接受它需要的参数。 */
export const sceneCommandSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("PLAY_ANIMATION"), animation: nonEmpty }),
  z.object({ ...base, action: z.literal("SET_EXPRESSION"), expression: nonEmpty }),
  z.object({ ...base, action: z.literal("HIGHLIGHT"), targets: targetsSchema }),
  z.object({ ...base, action: z.literal("FOCUS"), targets: targetsSchema }),
  z.object({
    ...base,
    action: z.literal("SET_VISIBLE"),
    targets: targetsSchema,
    visible: z.boolean()
  }),
  z.object({
    ...base,
    action: z.literal("SET_MATERIAL"),
    targets: targetsSchema,
    material: nonEmpty
  }),
  z.object({ ...base, action: z.literal("RESET") })
])

export type SceneCommand = z.infer<typeof sceneCommandSchema>

/** 工具结果可能是 JSON 字符串，也可能已被上游解析为对象，两种形态都处理；非法结果返回 null。 */
export function parseSceneCommand(result: unknown): SceneCommand | null {
  let value: unknown = result
  if (typeof result === "string") {
    try {
      value = JSON.parse(result)
    } catch {
      return null
    }
  }
  // 助理工具结果是公共事件载荷，指令放在工具声明的 clientCommand（JSON 字符串）中
  if (typeof value === "object" && value !== null && "clientCommand" in value) {
    const clientCommand = (value as { clientCommand: unknown }).clientCommand
    if (typeof clientCommand !== "string") return null
    try {
      value = JSON.parse(clientCommand)
    } catch {
      return null
    }
  }
  const parsed = sceneCommandSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}
