/**
 * 引导层的宿主接线：订阅命令总线中的引导命令，读向导文档，把状态交给语义组件 GuideLayer 呈现。
 * 命令（工具箱、命令行、以后由助理经工具调用发出）：
 * - shell.guide { guide: 短码 }：开始一份向导文档；
 * - shell.guide-mark { marks: [{ anchor, text?, icon?, placement?, ttl? }] }：在锚点上加标记；
 * - shell.guide-clear：清除全部标记。
 * 向导文档的内容按类型「向导」的 zod（guideContentSchema）校验，不合法时结束并记调试告警。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useMemo } from "react"
import { z } from "zod"
import { useAuth } from "@/lib/auth/use-auth"
import { useSdocDocByShortCode } from "../data/queries"
import { sdocDebug } from "../runtime/debug-log"
import { useSdocRuntime } from "../runtime/SdocRuntimeProvider"
import { GuideLayer } from "../sense-ui/widgets/guide-layer"
import { guideContentSchema, guideMarkSchema } from "../sense-ui/widgets/guide-layer.schema"
import { useGuideStore } from "./guide-store"

const marksPayload = z.object({ marks: z.array(guideMarkSchema).min(1) })

export function GuideHost() {
  const { commands } = useSdocRuntime()
  const { user } = useAuth()
  const tourCode = useGuideStore((s) => s.tourCode)
  const step = useGuideStore((s) => s.step)
  const marks = useGuideStore((s) => s.marks)
  const setStep = useGuideStore((s) => s.setStep)
  const finish = useGuideStore((s) => s.finish)
  const dismissMark = useGuideStore((s) => s.dismissMark)
  const { data: doc, isError } = useSdocDocByShortCode(tourCode)

  const parsed = useMemo(() => (doc ? guideContentSchema.safeParse(doc.content) : null), [doc])
  const steps = parsed?.success ? parsed.data.steps : null

  // 向导文档不存在或内容不合法时直接结束，不留遮罩
  useEffect(() => {
    if (!tourCode) return
    if (isError || doc === null || (parsed && !parsed.success)) {
      sdocDebug.warn("引导", `向导文档 ${tourCode} 不存在或内容不合法`, parsed?.error)
      useGuideStore.setState({ tourCode: null, step: 0 })
    }
  }, [tourCode, doc, isError, parsed])

  useEffect(
    () =>
      commands.subscribe(({ target, type, payload }) => {
        if (target.kind !== "shell") return
        const guide = useGuideStore.getState()
        switch (type) {
          case "shell.guide":
            if (typeof payload?.guide === "string") guide.start(payload.guide)
            break
          case "shell.guide-mark": {
            // 标记来自文档或助理注入的命令参数，非法时整条忽略
            const result = marksPayload.safeParse(payload)
            if (result.success) guide.addMarks(result.data.marks)
            else sdocDebug.warn("引导", "shell.guide-mark 参数不合法", result.error)
            break
          }
          case "shell.guide-clear":
            guide.clearMarks()
            break
        }
      }),
    [commands]
  )

  return (
    <GuideLayer
      tour={steps ? { steps, index: Math.min(step, steps.length - 1) } : null}
      marks={marks}
      onStep={setStep}
      onClose={() => finish(user?.id)}
      onDismissMark={dismissMark}
    />
  )
}
