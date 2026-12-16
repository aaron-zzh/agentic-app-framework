/**
 * 文件管理的上传对话框：拖入、点击或粘贴选文件（sense.file-upload），选中即逐个上传为平台文件（uploadFile，不压缩），
 * 每个文件一行进度，失败可重试；每传完一个刷新文件列表。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { useQueryClient } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { fileQueryKeys } from "@/lib/api/rest/system/file"
import { uploadFile } from "@/lib/hooks/use-file-upload"
import { FileUpload } from "../sense-ui/widgets/file-upload"

/** 单个文件上限（前端校验；后端另有自己的上限，超出时上传失败并显示原因） */
const MAX_FILE_BYTES = 100 * 1024 * 1024

export function FileUploadDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()

  // 对话框关闭时内容卸载，再打开即是新队列
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>上传文件</DialogTitle>
          <DialogDescription>选中即上传，原样保存，不压缩</DialogDescription>
        </DialogHeader>
        <FileUpload
          multiple
          maxFiles={50}
          maxFileSize={MAX_FILE_BYTES}
          hint="任意类型，单个不超过 100 MB，一次最多 50 个"
          onUpload={async (file, helpers) => {
            await uploadFile(file, { storagePurpose: "MASTER", compress: false }, helpers)
          }}
          onUploadSuccess={() => queryClient.invalidateQueries({ queryKey: fileQueryKeys.all })}
          className="max-h-[50vh] overflow-y-auto"
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            完成
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
