/**
 * 媒体版本 generationInfo 读取——提取生成所用提示词与模型，并构建复用提示词的创作页地址。
 * @author AaronZZH & Kiro
 *
 * ```ts
 * const info = readGenerationPrompt(media.currentVersion.generationInfo)
 * if (info) router.push(buildReusePromptPath(media.mediaType, info))
 * ```
 */

import type { MediaGenerationMode } from "@/features/studio/media-generation/types"
import { getMediaGenerationPath } from "@/features/studio/media-generation/types"
import type { AigcMediaType } from "./types"

export interface GenerationPromptInfo {
  prompt: string
  model?: string
}

const MODE_BY_MEDIA_TYPE: Record<AigcMediaType, MediaGenerationMode> = {
  IMAGE: "image",
  VIDEO: "video",
  AUDIO: "voice",
  MUSIC: "music",
  MODEL_3D: "model-3d"
}

/** 解析 generationInfo JSON；无提示词或解析失败时返回 null。 */
export function readGenerationPrompt(
  generationInfo: string | null | undefined
): GenerationPromptInfo | null {
  if (!generationInfo) return null
  try {
    const parsed: unknown = JSON.parse(generationInfo)
    if (parsed === null || typeof parsed !== "object") return null
    const record = parsed as Record<string, unknown>
    if (typeof record.prompt !== "string" || record.prompt.trim() === "") return null
    return {
      prompt: record.prompt,
      model: typeof record.model === "string" && record.model ? record.model : undefined
    }
  } catch {
    return null
  }
}

/** 构建复用提示词的创作页地址（只填入输入框，不自动提交）。 */
export function buildReusePromptPath(mediaType: AigcMediaType, info: GenerationPromptInfo): string {
  return getMediaGenerationPath(MODE_BY_MEDIA_TYPE[mediaType], {
    prompt: info.prompt,
    model: info.model
  })
}
