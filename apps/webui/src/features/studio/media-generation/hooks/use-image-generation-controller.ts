/**
 * 图像生成 controller。
 *
 * 管理模型、参数、技能、多参考图上传和任务提交，不依赖页面路由与结果展示。
 * 参考图上限取模型 imageConfig.edit.maxInputImages。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useCallback, useMemo, useState } from "react"
import { toast } from "sonner"
import { useAigcStore } from "@/features/aigc/store"
import type {
  MediaGenerationControllerOptions,
  MediaImageAttachment,
  PendingMediaImageAttachment
} from "@/features/studio/media-generation/types"
import { type AiModelVO, useAiSkills, useGenerateImage } from "@/lib/api/rest/ai"
import {
  type AigcBrandProfileSelection,
  mergeAigcSystemPrompts,
  useRunAigcAction
} from "@/lib/api/rest/ai/aigc"
import { mediaApi } from "@/lib/api/rest/media"
import { useEstimateAigcCredits } from "@/lib/hooks/use-estimate-aigc-credits"
import { useFileUpload } from "@/lib/hooks/use-file-upload"
import { useGenerationParams } from "@/lib/hooks/use-generation-params"
import { useModelSelector } from "@/lib/hooks/use-model-selector"

/**
 * 解析模型可接受的参考图张数：未声明 imageConfig 时按单张处理；
 * 声明了 imageConfig 但无 edit 能力时不支持参考图。
 */
export function resolveMaxImageReferenceCount(model: AiModelVO | undefined): number {
  const imageConfig = model?.imageConfig
  if (!imageConfig) return 1
  if (!imageConfig.edit) return 0
  return imageConfig.edit.maxInputImages ?? 1
}

export function useImageGenerationController({
  projectTarget,
  initialDraft,
  onTaskSubmitted
}: MediaGenerationControllerOptions = {}) {
  const [prompt, setPrompt] = useState(initialDraft?.prompt ?? "")
  const [selectedBrandProfile, setSelectedBrandProfile] =
    useState<AigcBrandProfileSelection | null>(null)
  const [referenceImages, setReferenceImages] = useState<MediaImageAttachment[]>(() =>
    initialDraft?.referenceImageFileId
      ? [
          {
            fileId: initialDraft.referenceImageFileId,
            url: initialDraft.referenceImagePreviewUrl ?? "",
            previewSrc: initialDraft.referenceImagePreviewUrl ?? "",
            name: "参考图",
            source: "UPLOAD"
          }
        ]
      : []
  )
  const [pendingImage, setPendingImage] = useState<PendingMediaImageAttachment | null>(null)

  const { upload, uploading, progress } = useFileUpload()
  const selectedSkillId = useAigcStore((state) => state.selectedSkillId)
  const setSelectedSkillId = useAigcStore((state) => state.setSelectedSkillId)
  const { data: allSkills } = useAiSkills()
  const selectedSkill = allSkills?.find((skill) => skill.id === selectedSkillId) ?? null

  const {
    options: modelOptions,
    modelId,
    setModelId,
    currentModel
  } = useModelSelector("IMAGE_GEN", { defaultValue: initialDraft?.model ?? "n1n:gpt-image-2" })
  const { params, onChangeParams, resolvedSize } = useGenerationParams(currentModel)
  const generateImage = useGenerateImage()
  const runAction = useRunAigcAction()
  const maxReferenceImages = resolveMaxImageReferenceCount(currentModel)
  const estimateParams = useMemo(
    () => ({
      imageCount: params.imageCount ?? 1,
      width: resolvedSize.width,
      height: resolvedSize.height,
      quality: params.quality
    }),
    [params.imageCount, params.quality, resolvedSize.height, resolvedSize.width]
  )
  const creditEstimate = useEstimateAigcCredits({
    type: "IMAGE",
    model: modelId,
    prompt,
    params: estimateParams,
    enabled: Boolean(modelId)
  })

  const resolveUploadedAttachment = useCallback(
    async (file: File, previewSrc: string): Promise<MediaImageAttachment> => {
      const result = await upload(file)
      if (!projectTarget) {
        return {
          fileId: result.fileId,
          url: result.url,
          previewSrc,
          name: file.name,
          source: "UPLOAD"
        }
      }
      const media = await mediaApi.materializeUploadedImage({
        fileId: result.fileId,
        name: file.name,
        originalProjectId: projectTarget.projectId
      })
      URL.revokeObjectURL(previewSrc)
      return {
        fileId: media.currentVersion.fileId,
        url: media.currentVersion.url,
        previewSrc: media.currentVersion.thumbnailUrl ?? media.currentVersion.url,
        name: media.name,
        source: "UPLOAD",
        mediaVersionId: media.currentVersion.id
      }
    },
    [projectTarget, upload]
  )

  const uploadReferenceImages = useCallback(
    async (files: File[]) => {
      const remaining = maxReferenceImages - referenceImages.length
      if (remaining <= 0) {
        toast.info(`当前模型最多支持 ${maxReferenceImages} 张参考图`)
        return
      }
      if (files.length > remaining) {
        toast.info(`当前模型最多支持 ${maxReferenceImages} 张参考图`)
      }

      for (const file of files.slice(0, remaining)) {
        const previewSrc = URL.createObjectURL(file)
        setPendingImage({ name: file.name, previewSrc })
        try {
          const attachment = await resolveUploadedAttachment(file, previewSrc)
          setReferenceImages((current) => [...current, attachment])
        } catch {
          URL.revokeObjectURL(previewSrc)
          toast.error(`参考图「${file.name}」上传失败`)
        } finally {
          setPendingImage(null)
        }
      }
    },
    [maxReferenceImages, referenceImages.length, resolveUploadedAttachment]
  )

  const addReferenceImage = useCallback(
    (attachment: MediaImageAttachment) => {
      setReferenceImages((current) => {
        if (
          attachment.mediaVersionId !== undefined &&
          current.some((image) => image.mediaVersionId === attachment.mediaVersionId)
        ) {
          toast.info("该项目素材已添加")
          return current
        }
        if (current.length >= maxReferenceImages) {
          toast.info(`当前模型最多支持 ${maxReferenceImages} 张参考图`)
          return current
        }
        return [...current, attachment]
      })
    },
    [maxReferenceImages]
  )

  const removeReferenceImage = useCallback((index: number) => {
    setReferenceImages((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }, [])

  const resetInputs = useCallback(() => {
    setPrompt("")
    setReferenceImages([])
    setPendingImage(null)
  }, [])

  const submit = useCallback(async () => {
    const normalizedPrompt = prompt.trim()
    if (!normalizedPrompt && referenceImages.length === 0) {
      toast.error("请输入创作描述")
      return
    }
    if (referenceImages.length > maxReferenceImages) {
      toast.error(
        maxReferenceImages === 0
          ? "当前模型不支持参考图，请移除参考图或切换模型"
          : `当前模型最多支持 ${maxReferenceImages} 张参考图，请移除多余图片`
      )
      return
    }

    try {
      const { width, height, sizePreset } = resolvedSize
      const imageConfig = currentModel?.imageConfig
      if (projectTarget) {
        const run = await runAction.mutateAsync({
          projectId: projectTarget.projectId,
          data: {
            objectId: projectTarget.objectId,
            actionKey: projectTarget.actionKey,
            prompt: normalizedPrompt || "参考图生成",
            requestedModelId: modelId ?? undefined,
            actionArguments: {
              width,
              height,
              imageCount: params.imageCount,
              promptExtend: params.promptExtend,
              quality: params.quality,
              format: params.format,
              background: params.background,
              contentModeration: params.contentModeration,
              seed: params.seed && params.seed > 0 ? params.seed : undefined
            },
            attachmentMediaVersionIds: referenceImages
              .map((image) => image.mediaVersionId)
              .filter((id): id is number => id !== undefined),
            expectedProjectVersion: projectTarget.projectVersion,
            expectedGraphRevision: projectTarget.graphRevision,
            confirmed: true,
            idempotencyKey: crypto.randomUUID()
          }
        })
        toast.success(`项目图像执行已提交（#${run.id}）`)
        resetInputs()
        onTaskSubmitted?.({ mode: "image", executionRunId: run.id })
        return
      }

      const imageFileIds = referenceImages
        .map((image) => image.fileId)
        .filter((fileId): fileId is number => fileId !== undefined)
      const taskId = await generateImage.mutateAsync({
        prompt: normalizedPrompt || "参考图生成",
        model: modelId ?? undefined,
        width,
        height,
        sizePreset,
        aspectRatio: imageConfig?.mode === "ratio" ? params.aspectRatio : undefined,
        imageCount: params.imageCount,
        promptExtend: params.promptExtend,
        quality: params.quality,
        format: params.format,
        background: params.background,
        contentModeration: params.contentModeration,
        seed: params.seed && params.seed > 0 ? params.seed : undefined,
        imageFileIds: imageFileIds.length > 0 ? imageFileIds : undefined,
        systemPrompt: mergeAigcSystemPrompts(
          selectedSkill?.currentVersion?.content,
          selectedBrandProfile?.systemPrompt
        )
      })
      toast.success(`图像任务已提交（#${taskId}）`)
      resetInputs()
      onTaskSubmitted?.({ mode: "image", taskId })
    } catch (error) {
      if (projectTarget) {
        toast.error(error instanceof Error ? error.message : "提交失败，请重试")
      }
    }
  }, [
    currentModel,
    generateImage,
    maxReferenceImages,
    modelId,
    onTaskSubmitted,
    params,
    projectTarget,
    prompt,
    referenceImages,
    resetInputs,
    resolvedSize,
    runAction,
    selectedBrandProfile,
    selectedSkill
  ])

  const hasReferenceInput = projectTarget
    ? referenceImages.some((image) => image.mediaVersionId !== undefined)
    : referenceImages.some((image) => image.fileId !== undefined)

  return {
    prompt,
    setPrompt,
    referenceImages,
    pendingImage,
    maxReferenceImages,
    uploadReferenceImages,
    addReferenceImage,
    removeReferenceImage,
    uploadProgress: progress,
    modelOptions,
    modelId,
    setModelId,
    currentModel,
    params,
    onChangeParams,
    selectedBrandProfile,
    setSelectedBrandProfile,
    selectedSkill,
    creditEstimate,
    setSelectedSkillId,
    submit,
    isSubmitting: generateImage.isPending || runAction.isPending || uploading,
    canSubmit:
      !generateImage.isPending &&
      !runAction.isPending &&
      !uploading &&
      (prompt.trim().length > 0 || hasReferenceInput)
  }
}
