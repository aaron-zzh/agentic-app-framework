/**
 * 提交需求：创建规划任务，由规划会话把需求拆成若干草稿任务
 * @author AaronZZH & Kiro
 */

"use client"

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useSubmitPlan } from "../hooks/use-tasks"

interface PlanDialogProps {
  projectId: number
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 规划任务创建后回调，传入任务 ID，用于跳转到详情 */
  onCreated: (taskId: number) => void
}

export function PlanDialog({ projectId, open, onOpenChange, onCreated }: PlanDialogProps) {
  const uid = useId()
  const [title, setTitle] = useState("")
  const [requirement, setRequirement] = useState("")
  const { mutate: submit, isPending } = useSubmitPlan(projectId)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    submit(
      { title: title.trim(), requirement: requirement.trim() },
      {
        onSuccess: (task) => {
          onOpenChange(false)
          setTitle("")
          setRequirement("")
          onCreated(task.id)
        }
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>提交需求</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${uid}-title`}>需求标题</Label>
            <Input
              id={`${uid}-title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-requirement`}>需求描述</Label>
            <Textarea
              id={`${uid}-requirement`}
              value={requirement}
              onChange={(event) => setRequirement(event.target.value)}
              placeholder="要做什么、做到什么程度。规划会话只读代码，不会修改文件。"
              rows={6}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "提交中..." : "提交规划"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
