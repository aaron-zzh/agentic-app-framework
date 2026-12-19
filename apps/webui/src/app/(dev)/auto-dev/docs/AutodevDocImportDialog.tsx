/**
 * 按需导入开发文档弹窗（指定 docs/ 下的单个 md 文件或目录）
 * @author AaronZZH & Kiro
 */
"use client"

import { useId, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useImportAutodevDocs } from "@/lib/api/rest/knowledge/autodev-document"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AutodevDocImportDialog({ open, onOpenChange }: Props) {
  const uid = useId()
  const [path, setPath] = useState("")
  const { mutate: importDocs, isPending } = useImportAutodevDocs()

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const target = path.trim()
    if (!target.startsWith("docs/")) {
      toast.error("路径必须以 docs/ 开头")
      return
    }
    importDocs(target, {
      onSuccess: (count) => {
        toast.success(`已导入 ${count} 个文档`)
        onOpenChange(false)
        setPath("")
      },
      onError: () => toast.error("导入失败")
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>导入开发文档</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${uid}-path`}>文件或目录路径</Label>
            <Input
              id={`${uid}-path`}
              value={path}
              onChange={(e) => setPath(e.target.value)}
              placeholder="docs/design/framework/auto-dev"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "导入中..." : "导入"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
