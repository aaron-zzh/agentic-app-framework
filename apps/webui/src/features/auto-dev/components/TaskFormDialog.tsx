/**
 * 创建或编辑草稿任务。写入范围是任务允许修改的路径，相对项目根目录，可用通配符
 * @author AaronZZH & Kiro
 */

"use client"

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { DevTask, TaskKind, TaskSaveInput } from "@/lib/api/rest/auto-dev/types"
import { useCreateTask, useUpdateTask } from "../hooks/use-tasks"
import { CREATABLE_KINDS, KIND_LABEL } from "../status"
import { joinLines, splitLines } from "../text"

interface TaskFormDialogProps {
  projectId: number
  /** 同项目的任务，用来选择依赖 */
  tasks: DevTask[]
  /** 编辑时传入草稿任务，创建时不传 */
  task?: DevTask
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function TaskFormDialog({
  projectId,
  tasks,
  task,
  open,
  onOpenChange
}: TaskFormDialogProps) {
  const uid = useId()
  const [title, setTitle] = useState(task?.title ?? "")
  const [description, setDescription] = useState(task?.description ?? "")
  const [acceptance, setAcceptance] = useState(task?.acceptance ?? "")
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? "OTHER")
  const [scope, setScope] = useState(joinLines(task?.writeScope ?? []))
  const [dependsOn, setDependsOn] = useState<number[]>(task?.dependsOn ?? [])
  const create = useCreateTask(projectId)
  const update = useUpdateTask(task?.id ?? 0)
  const pending = create.isPending || update.isPending
  const candidates = tasks.filter((item) => item.id !== task?.id && item.kind !== "PLAN")

  function toggleDependency(id: number, checked: boolean) {
    setDependsOn((current) => (checked ? [...current, id] : current.filter((item) => item !== id)))
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const input: TaskSaveInput = {
      title: title.trim(),
      description,
      acceptance,
      kind,
      writeScope: splitLines(scope),
      dependsOn
    }
    const options = { onSuccess: () => onOpenChange(false) }
    if (task) {
      update.mutate(input, options)
    } else {
      create.mutate(input, options)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{task ? "编辑草稿任务" : "新建任务"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${uid}-title`}>标题</Label>
            <Input
              id={`${uid}-title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-kind`}>类型</Label>
            <Select value={kind} onValueChange={(value) => setKind((value as TaskKind) ?? "OTHER")}>
              <SelectTrigger id={`${uid}-kind`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CREATABLE_KINDS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {KIND_LABEL[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-description`}>说明</Label>
            <Textarea
              id={`${uid}-description`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-acceptance`}>完成标准</Label>
            <Textarea
              id={`${uid}-acceptance`}
              value={acceptance}
              onChange={(event) => setAcceptance(event.target.value)}
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-scope`}>写入范围（每行一个路径或通配符）</Label>
            <Textarea
              id={`${uid}-scope`}
              value={scope}
              onChange={(event) => setScope(event.target.value)}
              placeholder="apps/service/aaf-auto-dev/src/**"
              rows={3}
              required
            />
          </div>
          {candidates.length > 0 ? (
            <fieldset className="space-y-2">
              <legend className="font-medium text-sm">依赖（合并后本任务才会启动）</legend>
              <div className="max-h-36 space-y-1 overflow-y-auto">
                {candidates.map((item) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`${uid}-dep-${item.id}`}
                      checked={dependsOn.includes(item.id)}
                      onCheckedChange={(checked) => toggleDependency(item.id, checked === true)}
                    />
                    <Label htmlFor={`${uid}-dep-${item.id}`} className="min-w-0 flex-1 truncate">
                      #{item.seq} {item.title}
                    </Label>
                  </div>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "保存中..." : "保存"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
