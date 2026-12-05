/**
 * 图像生成 Composer。
 *
 * 可用于完整媒体工作台，也可通过 embedded 外观独立嵌入画布图片节点。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Wand2 } from "lucide-react"
import { useCallback, useState } from "react"
import { ModelParamsPopover } from "@/components/common/ModelParamsPopover"
import { ModelSelector } from "@/components/common/ModelSelector"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { BrandProfilePicker } from "@/features/aigc/generation/BrandProfilePicker"
import { PromptTemplateDialog } from "@/features/aigc/generation/PromptTemplateDialog"
import { SkillPickerContent } from "@/features/aigc/generation/SkillPicker"
import {
  buildPromptWithSnippets,
  SnippetPickerDialog
} from "@/features/aigc/generation/SnippetPickerDialog"
import { ImageUploadChip } from "@/features/studio/home/ImageUploadChip"
import { MediaComposerShell } from "@/features/studio/media-generation/components/MediaComposerShell"
import { MediaImageSourceMenu } from "@/features/studio/media-generation/components/MediaImageSourceMenu"
import { useImageGenerationController } from "@/features/studio/media-generation/hooks/use-image-generation-controller"
import type {
  MediaGenerationComposerProps,
  MediaTaskSubmission
} from "@/features/studio/media-generation/types"
import type { AigcSnippet } from "@/lib/api/rest/ai/aigc"
import { cn } from "@/lib/utils"

/** 渲染图像生成输入、模型、技能和参数控件。 */
export function ImageGenerationComposer(props: MediaGenerationComposerProps) {
  const [prompt, setPrompt] = useState(props.initialDraft?.prompt ?? "")
  const [selectedSnippets, setSelectedSnippets] = useState<AigcSnippet[]>([])
  const handleTaskSubmitted = useCallback(
    (submission: MediaTaskSubmission) => {
      setPrompt("")
      setSelectedSnippets([])
      props.onTaskSubmitted?.(submission)
    },
    [props.onTaskSubmitted]
  )
  const controller = useImageGenerationController({
    projectTarget: props.projectTarget,
    initialDraft: props.initialDraft,
    onTaskSubmitted: handleTaskSubmitted
  })
  const [skillPickerOpen, setSkillPickerOpen] = useState(false)

  const handlePromptChange = useCallback(
    (nextPrompt: string) => {
      setPrompt(nextPrompt)
      controller.setPrompt(buildPromptWithSnippets(nextPrompt, selectedSnippets))
    },
    [controller.setPrompt, selectedSnippets]
  )
  const handleSelectedSnippetsChange = useCallback(
    (nextSnippets: AigcSnippet[]) => {
      setSelectedSnippets(nextSnippets)
      controller.setPrompt(buildPromptWithSnippets(prompt, nextSnippets))
    },
    [controller.setPrompt, prompt]
  )
  const handleRemoveSnippet = useCallback(
    (snippetId: number) => {
      handleSelectedSnippetsChange(selectedSnippets.filter((snippet) => snippet.id !== snippetId))
    },
    [handleSelectedSnippetsChange, selectedSnippets]
  )

  const hasReferenceImages = controller.referenceImages.length > 0
  const referenceCount = controller.referenceImages.length + (controller.pendingImage ? 1 : 0)
  const canAddReference = referenceCount < controller.maxReferenceImages

  return (
    <MediaComposerShell
      prompt={prompt}
      onPromptChange={handlePromptChange}
      onSubmit={controller.submit}
      placeholder="描述你想生成的图像内容..."
      canSubmit={controller.canSubmit}
      isSubmitting={controller.isSubmitting}
      creditEstimate={controller.creditEstimate}
      selectedSnippets={selectedSnippets}
      onRemoveSnippet={handleRemoveSnippet}
      leadingTools={props.leadingTools}
      headerTools={
        <div className="flex items-center gap-1.5">
          <PromptTemplateDialog
            type="IMAGE_GEN"
            hasReferenceImages={hasReferenceImages}
            onSelect={handlePromptChange}
            triggerClassName="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-foreground/8 px-2.5 text-muted-foreground text-xs transition-colors hover:bg-foreground/[0.06]"
          />
          <SnippetPickerDialog
            selectedSnippets={selectedSnippets}
            onSelectedSnippetsChange={handleSelectedSnippetsChange}
            triggerClassName="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-foreground/8 px-2.5 text-muted-foreground text-xs transition-colors hover:bg-foreground/[0.06]"
          />
          <BrandProfilePicker
            value={controller.selectedBrandProfile}
            onChange={controller.setSelectedBrandProfile}
            triggerClassName="flex h-8 shrink-0 items-center gap-1 rounded-lg border border-foreground/8 px-2.5 text-muted-foreground text-xs transition-colors hover:bg-foreground/[0.06]"
          />
        </div>
      }
      appearance={props.appearance}
      className={props.className}
      attachments={
        referenceCount > 0 ? (
          <>
            {controller.referenceImages.map((image, index) => (
              <ImageUploadChip
                key={`${image.url}-${index}`}
                name={image.name}
                progress={100}
                previewSrc={image.previewSrc}
                onRemove={() => controller.removeReferenceImage(index)}
              />
            ))}
            {controller.pendingImage ? (
              <ImageUploadChip
                name={controller.pendingImage.name}
                progress={controller.uploadProgress}
                previewSrc={controller.pendingImage.previewSrc}
              />
            ) : null}
          </>
        ) : null
      }
      tools={
        <>
          <MediaImageSourceMenu
            label={
              controller.maxReferenceImages === 0
                ? "当前模型不支持参考图"
                : `添加参考图（${controller.referenceImages.length}/${controller.maxReferenceImages}）`
            }
            compact
            multiple={controller.maxReferenceImages > 1}
            disabled={controller.isSubmitting || !canAddReference}
            projectTarget={props.projectTarget}
            onSelectFiles={(files) => void controller.uploadReferenceImages(files)}
            onSelectProject={controller.addReferenceImage}
          />

          <ModelSelector
            variant="dropdown"
            options={controller.modelOptions}
            value={controller.modelId}
            onChange={controller.setModelId}
            className="h-8 shrink-0 gap-1 rounded-lg border border-foreground/8 px-2.5 text-muted-foreground text-xs hover:bg-foreground/[0.06]"
          />

          <Popover open={skillPickerOpen} onOpenChange={setSkillPickerOpen}>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  className={cn(
                    "flex h-8 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs transition-colors",
                    controller.selectedSkill
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-foreground/8 text-muted-foreground hover:bg-foreground/6"
                  )}
                />
              }
            >
              <Wand2 className="size-3" />
              {controller.selectedSkill ? controller.selectedSkill.name : "技能"}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 p-0" sideOffset={6}>
              <SkillPickerContent onClose={() => setSkillPickerOpen(false)} />
            </PopoverContent>
          </Popover>

          <ModelParamsPopover
            model={controller.currentModel}
            params={controller.params}
            onChangeParams={controller.onChangeParams}
            isEditMode={Boolean(hasReferenceImages && controller.currentModel?.imageConfig?.edit)}
          />
        </>
      }
    />
  )
}
