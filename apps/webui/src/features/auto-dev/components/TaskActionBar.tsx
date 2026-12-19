/**
 * 任务底部操作栏：按状态给出确认、取消、重试、批准、退回
 * @author AaronZZH & Kiro
 */

"use client"

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { DevTask } from "@/lib/api/rest/auto-dev/types"
import { useTaskActions } from "../hooks/use-tasks"
import { ACTIVE_STATUSES } from "../status"

interface TaskActionBarProps {
  task: DevTask
  onEdit: () => void
}

type Confirming = "cancel" | "approve" | null

const CONFIRM_TEXT = {
  cancel: { title: "取消任务", description: "会终止正在进行的会话并清理工作区，确定取消吗？" },
  approve: { title: "批准并合并", description: "任务分支会合并到集成分支，确定批准吗？" }
} as const

export function TaskActionBar({ task, onEdit }: TaskActionBarProps) {
  const uid = useId()
  const actions = useTaskActions(task.id)
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState("")

  const busy =
    actions.start.isPending ||
    actions.cancel.isPending ||
    actions.retry.isPending ||
    actions.approve.isPending ||
    actions.reject.isPending
  const canCancel =
    task.status === "DRAFT" ||
    task.status === "READY" ||
    task.status === "IN_REVIEW" ||
    task.status === "FAILED" ||
    task.status === "INTERRUPTED" ||
    ACTIVE_STATUSES.includes(task.status)

  if (task.status === "MERGED" || task.status === "CANCELLED") {
    return null
  }

  function handleConfirm() {
    if (confirming === "cancel") {
      actions.cancel.mutate()
    } else if (confirming === "approve") {
      actions.approve.mutate()
    }
    setConfirming(null)
  }

  function handleReject(event: React.FormEvent) {
    event.preventDefault()
    actions.reject.mutate(reason.trim(), {
      onSuccess: () => {
        setRejecting(false)
        setReason("")
      }
    })
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {task.status === "DRAFT" ? (
          <>
            <Button className="h-11 flex-1" disabled={busy} onClick={() => actions.start.mutate()}>
              确认，加入调度
            </Button>
            <Button variant="outline" className="h-11" disabled={busy} onClick={onEdit}>
              编辑
            </Button>
          </>
        ) : null}
        {task.status === "IN_REVIEW" ? (
          <>
            <Button
              className="h-11 flex-1"
              disabled={busy}
              onClick={() => setConfirming("approve")}
            >
              批准并合并
            </Button>
            <Button
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={() => setRejecting(true)}
            >
              退回
            </Button>
          </>
        ) : null}
        {task.status === "FAILED" || task.status === "INTERRUPTED" ? (
          <Button className="h-11 flex-1" disabled={busy} onClick={() => actions.retry.mutate()}>
            重试
          </Button>
        ) : null}
        {canCancel ? (
          <Button
            variant="destructive"
            className="h-11"
            disabled={busy}
            onClick={() => setConfirming("cancel")}
          >
            取消任务
          </Button>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming ? CONFIRM_TEXT[confirming].title : ""}
        description={confirming ? CONFIRM_TEXT[confirming].description : undefined}
        variant={confirming === "cancel" ? "destructive" : "default"}
        onConfirm={handleConfirm}
      />

      <Dialog open={rejecting} onOpenChange={setRejecting}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>退回任务</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReject} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${uid}-reason`}>原因（可选）</Label>
              <Textarea
                id={`${uid}-reason`}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setRejecting(false)}>
                取消
              </Button>
              <Button type="submit" disabled={actions.reject.isPending}>
                退回
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
