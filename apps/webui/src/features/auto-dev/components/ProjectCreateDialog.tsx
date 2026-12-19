/**
 * 新建开发项目弹窗。项目路径必须在服务端配置的允许根目录内，由后端校验
 * @author AaronZZH & Kiro
 */

"use client"

import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useCreateProject } from "../hooks/use-projects"
import { splitLines } from "../text"

interface ProjectCreateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ProjectCreateDialog({ open, onOpenChange }: ProjectCreateDialogProps) {
  const uid = useId()
  const [name, setName] = useState("")
  const [rootPath, setRootPath] = useState("")
  const [verify, setVerify] = useState("")
  const [concurrency, setConcurrency] = useState("2")
  const [autoStart, setAutoStart] = useState(false)
  const { mutate: create, isPending } = useCreateProject()

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    create(
      {
        name: name.trim(),
        rootPath: rootPath.trim(),
        verifyCommands: splitLines(verify),
        maxConcurrency: Number(concurrency),
        autoStart
      },
      {
        onSuccess: () => {
          onOpenChange(false)
          setName("")
          setRootPath("")
          setVerify("")
          setConcurrency("2")
          setAutoStart(false)
        }
      }
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>新建开发项目</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${uid}-name`}>项目名</Label>
            <Input
              id={`${uid}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-path`}>本机目录（绝对路径）</Label>
            <Input
              id={`${uid}-path`}
              value={rootPath}
              onChange={(event) => setRootPath(event.target.value)}
              placeholder="D:\code\my-project"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-verify`}>验证命令（每行一条）</Label>
            <Textarea
              id={`${uid}-verify`}
              value={verify}
              onChange={(event) => setVerify(event.target.value)}
              placeholder="pnpm check:affected"
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${uid}-concurrency`}>并发上限（1 到 8）</Label>
            <Input
              id={`${uid}-concurrency`}
              type="number"
              min={1}
              max={8}
              value={concurrency}
              onChange={(event) => setConcurrency(event.target.value)}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={`${uid}-auto`}>就绪后自动开始</Label>
            <Switch id={`${uid}-auto`} checked={autoStart} onCheckedChange={setAutoStart} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "创建中..." : "创建"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
