/**
 * 课程设定的表单字段（AAF-144 #14414 / #14418）：受众、单页时长、风格、生成数字人开关与讲解数字人、其他要求。
 * 导入窗口（新建演示）与审核台属性区共用；表单值以输入框文本保存，提交时用 courseInputOf 转换。
 * 数字人按需、默认关闭（12-20）：「生成数字人」关闭时隐藏讲解数字人选择（已选的不清除）。
 *
 * @example
 * const [form, setForm] = useState(EMPTY_COURSE)
 * <CourseSettingsFields idPrefix={`import-${session}`} value={form} onChange={setForm} digitalHuman={choice} />
 * submit({ course: courseInputOf(form, choice.id) })
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import type { SdocCourseSettingsInput } from "../runtime/resolvers"
import type { CourseSettings } from "../sense-ui/core/model/content.schema"
import { DigitalHumanSelect } from "./DigitalHumanSelect"
import type { DigitalHumanChoice } from "./use-digital-human-choice"

/** 课程设定的表单：时长以输入框文本保存，提交时再转数字 */
export interface CourseForm {
  audience: string
  pageSeconds: string
  style: string
  instruction: string
  /** 生成数字人（默认关闭） */
  avatarEnabled: boolean
}

export const EMPTY_COURSE: CourseForm = {
  audience: "",
  pageSeconds: "40",
  style: "",
  instruction: "",
  avatarEnabled: false
}
export const COURSE_INSTRUCTION_MAX = 500
export const PAGE_SECONDS_MIN = 10
export const PAGE_SECONDS_MAX = 600

/** 表单转提交的课程设定：空值不传；时长不是整数时不传（按 40），越界时限定在 10～600 */
export function courseInputOf(
  form: CourseForm,
  digitalHumanId: string | null
): SdocCourseSettingsInput {
  const seconds = Number.parseInt(form.pageSeconds, 10)
  const text = (value: string) => value.trim() || undefined
  return {
    audience: text(form.audience),
    pageSeconds: Number.isFinite(seconds)
      ? Math.min(Math.max(seconds, PAGE_SECONDS_MIN), PAGE_SECONDS_MAX)
      : undefined,
    style: text(form.style),
    digitalHumanId: digitalHumanId ?? undefined,
    instruction: text(form.instruction)?.slice(0, COURSE_INSTRUCTION_MAX),
    avatarEnabled: form.avatarEnabled || undefined
  }
}

/** 已存的课程设定 → 表单 */
export function courseFormOf(course: CourseSettings): CourseForm {
  return {
    audience: course.audience ?? "",
    pageSeconds: String(course.pageSeconds ?? 40),
    style: course.style ?? "",
    instruction: course.instruction ?? "",
    avatarEnabled: course.avatarEnabled === true
  }
}

interface CourseSettingsFieldsProps {
  /** 输入框 id 前缀，同页多个表单时保证唯一 */
  idPrefix: string
  value: CourseForm
  onChange: (next: CourseForm) => void
  digitalHuman: DigitalHumanChoice
  disabled?: boolean
  /** 布局：grid 为两列（导入窗口），stack 为单列（属性区） */
  layout?: "grid" | "stack"
}

export function CourseSettingsFields({
  idPrefix,
  value,
  onChange,
  digitalHuman,
  disabled,
  layout = "grid"
}: CourseSettingsFieldsProps) {
  const set = (patch: Partial<CourseForm>) => onChange({ ...value, ...patch })
  return (
    <div className="space-y-2">
      <div className={layout === "grid" ? "grid grid-cols-2 gap-2" : "space-y-2"}>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-audience`} className="text-xs">
            受众
          </Label>
          <Input
            id={`${idPrefix}-audience`}
            value={value.audience}
            maxLength={100}
            disabled={disabled}
            placeholder="如：初中生、企业新员工"
            onChange={(event) => set({ audience: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-seconds`} className="text-xs">
            单页时长（秒）
          </Label>
          <Input
            id={`${idPrefix}-seconds`}
            type="number"
            inputMode="numeric"
            min={PAGE_SECONDS_MIN}
            max={PAGE_SECONDS_MAX}
            value={value.pageSeconds}
            disabled={disabled}
            onChange={(event) => set({ pageSeconds: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-style`} className="text-xs">
            风格
          </Label>
          <Input
            id={`${idPrefix}-style`}
            value={value.style}
            maxLength={100}
            disabled={disabled}
            placeholder="如：轻松口语、严谨讲授"
            onChange={(event) => set({ style: event.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-avatar`} className="text-xs">
            生成数字人
          </Label>
          <div className="flex h-8 items-center">
            <Switch
              id={`${idPrefix}-avatar`}
              checked={value.avatarEnabled}
              disabled={disabled}
              onCheckedChange={(checked) => set({ avatarEnabled: checked })}
            />
          </div>
        </div>
        {value.avatarEnabled ? (
          <div className="space-y-1.5">
            <span className="block text-xs">讲解数字人</span>
            <DigitalHumanSelect choice={digitalHuman} disabled={disabled} />
          </div>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-instruction`} className="text-xs">
          其他要求
        </Label>
        <Textarea
          id={`${idPrefix}-instruction`}
          value={value.instruction}
          maxLength={COURSE_INSTRUCTION_MAX}
          rows={2}
          disabled={disabled}
          placeholder="如：多举生活中的例子，避免英文缩写"
          onChange={(event) => set({ instruction: event.target.value })}
        />
        <p className="text-right text-muted-foreground text-xs tabular-nums">
          {value.instruction.length}/{COURSE_INSTRUCTION_MAX}
        </p>
      </div>
    </div>
  )
}
