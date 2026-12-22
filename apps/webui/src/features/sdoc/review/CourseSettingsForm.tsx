/**
 * 属性区的课程设定表单（AAF-144 #14418）：与导入窗口共用 CourseSettingsFields，显式保存（一次文档写入，写内容根 data.course）。
 * 有修改时底部出现「保存」「还原」；音色与语速跟随数字人，只读显示。表单脏值为组件本地状态，保存或还原即丢弃。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import {
  type CourseForm,
  CourseSettingsFields,
  courseFormOf,
  courseInputOf
} from "../presentation/CourseSettingsFields"
import type { DigitalHumanChoice } from "../presentation/use-digital-human-choice"
import { useAvailableDigitalHumans } from "../presentation/use-presenter"
import type { CourseSettings } from "../sense-ui/core/model/content.schema"

interface CourseSettingsFormProps {
  docUid: string
  course: CourseSettings
  saving: boolean
  onSave: (next: CourseSettings) => void
}

/** 表单值 → 要写入的课程设定：保留表单不编辑的音色与语速；空值去掉 */
function nextCourse(
  course: CourseSettings,
  form: CourseForm,
  digitalHumanId: string | null
): CourseSettings {
  const input = courseInputOf(form, digitalHumanId)
  const merged: CourseSettings = { ...course, ...input }
  return Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined)
  ) as CourseSettings
}

export function CourseSettingsForm({ docUid, course, saving, onSave }: CourseSettingsFormProps) {
  const [form, setForm] = useState<CourseForm>(() => courseFormOf(course))
  const [digitalHumanId, setDigitalHumanId] = useState<string | null>(course.digitalHumanId ?? null)
  const { list, isPending } = useAvailableDigitalHumans()
  const choice: DigitalHumanChoice = {
    list,
    id: digitalHumanId,
    setId: setDigitalHumanId,
    isPending
  }

  // 外部修改（如另一画板保存）后回到已存值；按内容比较，其他保存（如讲稿）不打断编辑
  const courseKey = JSON.stringify(course)
  // biome-ignore lint/correctness/useExhaustiveDependencies: course 由 courseKey 代表
  useEffect(() => {
    setForm(courseFormOf(course))
    setDigitalHumanId(course.digitalHumanId ?? null)
  }, [courseKey])

  const saved = courseFormOf(course)
  const dirty =
    form.audience !== saved.audience ||
    form.pageSeconds !== saved.pageSeconds ||
    form.style !== saved.style ||
    form.instruction !== saved.instruction ||
    form.avatarEnabled !== saved.avatarEnabled ||
    digitalHumanId !== (course.digitalHumanId ?? null)
  const voiceName = list.find((item) => String(item.id) === digitalHumanId)?.name

  return (
    <div className="space-y-3">
      <CourseSettingsFields
        idPrefix={`sdoc-review-course-${docUid}`}
        value={form}
        onChange={(next) => {
          setForm(next)
          // 「生成数字人」开关即时生效（画板与时间线马上显示或隐藏数字人），连同本栏未保存的修改一起保存
          if (next.avatarEnabled !== form.avatarEnabled) {
            onSave(nextCourse(course, next, digitalHumanId))
          }
        }}
        digitalHuman={choice}
        disabled={saving}
        layout="stack"
      />
      <p className="text-muted-foreground text-xs">
        音色 · 语速 {course.rate ?? 1.0}
        {course.voice
          ? `（${course.voice}）`
          : voiceName
            ? `（跟随${voiceName}）`
            : "（跟随数字人）"}
      </p>
      <p className="text-muted-foreground text-xs">修改后，重新起草讲稿时受影响的页会重写</p>
      {dirty && (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => {
              setForm(saved)
              setDigitalHumanId(course.digitalHumanId ?? null)
            }}
          >
            还原
          </Button>
          <Button
            size="sm"
            disabled={saving}
            onClick={() => onSave(nextCourse(course, form, digitalHumanId))}
          >
            保存
          </Button>
        </div>
      )}
    </div>
  )
}
