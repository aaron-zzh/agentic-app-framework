/**
 * 文件管理（视图种类 file-manager，应用文档「文件管理」的默认视图，地址 /sdoc/file-manager）：
 * 管理当前用户上传的平台文件（附件），界面参考 Minimal UI 的 File manager。
 * - 顶部：标题与上传（FileUploadDialog）；
 * - 筛选：文件名搜索（后端模糊匹配）与类型标签（后端只能按 MIME 精确匹配，先在当前页内筛）；列表与网格两种显示；
 * - 选择：勾选后批量删除（逐个调用删除接口），删除前确认；
 * - 点文件打开右侧详情（FileDetails）：预览、信息、下载、复制链接与删除；
 * - 分页：每页 50 个。
 * 服务端数据由 TanStack Query 管理（lib/api/rest/system/file）；筛选、显示方式与选择是视图运行状态。
 * 文件夹、分享、日期筛选与存储统计后端尚未提供，界面不显示。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { ChevronLeft, ChevronRight, LayoutGrid, List, Search, Trash2, Upload } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { type FileRecord, useDeleteFiles, useFileRecords } from "@/lib/api/rest/system/file"
import { cn } from "@/lib/utils"
import type { ViewRenderProps } from "../runtime/view-registry"
import { EmptyState } from "../sense-ui/widgets/empty-state"
import { formatBytes } from "../sense-ui/widgets/file-upload"
import { FileDetails } from "./FileDetails"
import { FileUploadDialog } from "./FileUploadDialog"
import { FILE_KINDS, type FileKind, fileKindOf } from "./file-kind"
import { FileKindIcon, FileThumb, formatTime } from "./file-parts"

const PAGE_SIZE = 50
const SEARCH_DELAY_MS = 300

type DisplayMode = "list" | "grid"

function useDebounced<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** 类型标签：全部 + 各分类，多选 */
function KindFilter({
  value,
  onChange
}: {
  value: FileKind[]
  onChange: (next: FileKind[]) => void
}) {
  const chip = "h-7 rounded-full border px-3 text-xs transition-colors"
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按类型筛选">
      <button
        type="button"
        aria-pressed={value.length === 0}
        onClick={() => onChange([])}
        className={cn(
          chip,
          value.length === 0 ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent"
        )}
      >
        全部
      </button>
      {FILE_KINDS.map((kind) => {
        const on = value.includes(kind.key)
        return (
          <button
            key={kind.key}
            type="button"
            aria-pressed={on}
            onClick={() =>
              onChange(on ? value.filter((item) => item !== kind.key) : [...value, kind.key])
            }
            className={cn(
              chip,
              "flex items-center gap-1.5",
              on ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent"
            )}
          >
            <FileKindIcon kind={kind.key} className="size-3.5" />
            {kind.label}
          </button>
        )
      })}
    </div>
  )
}

function FileList({
  files,
  selected,
  activeId,
  onToggle,
  onToggleAll,
  onOpen
}: {
  files: FileRecord[]
  selected: Set<number>
  activeId: number | null
  onToggle: (id: number) => void
  onToggleAll: (checked: boolean) => void
  onOpen: (file: FileRecord) => void
}) {
  const allChecked = files.length > 0 && files.every((file) => selected.has(file.id))
  return (
    <table className="w-full table-fixed text-sm">
      <thead className="sticky top-0 z-10 bg-background text-left text-muted-foreground text-xs">
        <tr className="border-b">
          <th className="w-10 px-3 py-2">
            <Checkbox
              aria-label="全选本页"
              checked={allChecked}
              onCheckedChange={(checked) => onToggleAll(checked === true)}
            />
          </th>
          <th className="px-2 py-2 font-normal">名称</th>
          <th className="@2xl:table-cell hidden w-24 px-2 py-2 font-normal">大小</th>
          <th className="@3xl:table-cell hidden w-24 px-2 py-2 font-normal">类型</th>
          <th className="@xl:table-cell hidden w-40 px-2 py-2 font-normal">上传时间</th>
        </tr>
      </thead>
      <tbody>
        {files.map((file) => {
          const kind = fileKindOf(file.mimeType, file.originalName)
          return (
            <tr
              key={file.id}
              onClick={() => onOpen(file)}
              className={cn(
                "cursor-pointer border-b hover:bg-accent/50",
                (selected.has(file.id) || activeId === file.id) && "bg-accent/60"
              )}
            >
              {/* biome-ignore lint/a11y/useKeyWithClickEvents: 勾选框自身可用键盘操作，这里只阻止点行 */}
              <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                <Checkbox
                  aria-label={`选择 ${file.originalName}`}
                  checked={selected.has(file.id)}
                  onCheckedChange={() => onToggle(file.id)}
                />
              </td>
              <td className="px-2 py-2">
                <button
                  type="button"
                  className="flex w-full min-w-0 items-center gap-2.5 text-left"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpen(file)
                  }}
                >
                  <FileThumb file={file} className="size-8 shrink-0 rounded-md [&_svg]:size-4" />
                  <span className="truncate" title={file.originalName}>
                    {file.originalName}
                  </span>
                </button>
              </td>
              <td className="@2xl:table-cell hidden px-2 py-2 text-muted-foreground tabular-nums">
                {formatBytes(file.size)}
              </td>
              <td className="@3xl:table-cell hidden px-2 py-2 text-muted-foreground">
                {FILE_KINDS.find((item) => item.key === kind)?.label}
              </td>
              <td className="@xl:table-cell hidden px-2 py-2 text-muted-foreground tabular-nums">
                {formatTime(file.createTime)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function FileGrid({
  files,
  selected,
  activeId,
  onToggle,
  onOpen
}: {
  files: FileRecord[]
  selected: Set<number>
  activeId: number | null
  onToggle: (id: number) => void
  onOpen: (file: FileRecord) => void
}) {
  const selecting = selected.size > 0
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3 p-4">
      {files.map((file) => {
        const checked = selected.has(file.id)
        return (
          <li
            key={file.id}
            className={cn(
              "group relative overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-md",
              (checked || activeId === file.id) && "ring-2 ring-primary"
            )}
          >
            <button type="button" className="block w-full text-left" onClick={() => onOpen(file)}>
              <FileThumb file={file} className="aspect-[4/3] w-full" />
              <span className="block space-y-0.5 p-2.5">
                <span className="block truncate font-medium text-xs" title={file.originalName}>
                  {file.originalName}
                </span>
                <span className="block text-[11px] text-muted-foreground tabular-nums">
                  {formatBytes(file.size)} · {formatTime(file.createTime).slice(0, 10)}
                </span>
              </span>
            </button>
            <span
              className={cn(
                "absolute top-2 left-2 rounded-md bg-background/90 p-1 shadow-sm transition-opacity",
                checked || selecting
                  ? "opacity-100"
                  : "opacity-0 focus-within:opacity-100 group-hover:opacity-100"
              )}
            >
              <Checkbox
                aria-label={`选择 ${file.originalName}`}
                checked={checked}
                onCheckedChange={() => onToggle(file.id)}
              />
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export function FileManagerView({ doc }: ViewRenderProps) {
  const [keyword, setKeyword] = useState("")
  const search = useDebounced(keyword.trim(), SEARCH_DELAY_MS)
  const [pageNo, setPageNo] = useState(1)
  const [kinds, setKinds] = useState<FileKind[]>([])
  const [mode, setMode] = useState<DisplayMode>("list")
  const [selected, setSelected] = useState<Set<number>>(() => new Set())
  const [active, setActive] = useState<FileRecord | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  /** 待确认删除的文件 */
  const [pendingDelete, setPendingDelete] = useState<number[] | null>(null)

  const query = useFileRecords({ pageNo, pageSize: PAGE_SIZE, originalName: search || undefined })
  const deleteFiles = useDeleteFiles()
  const page = query.data
  const total = page?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))

  // 换搜索词回到第一页
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只按搜索词触发
  useEffect(() => {
    setPageNo(1)
  }, [search])
  // 换页或换搜索词时清空选择
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只按页与搜索词清空
  useEffect(() => {
    setSelected(new Set())
  }, [pageNo, search])

  const files = useMemo(() => {
    const list = page?.list ?? []
    if (kinds.length === 0) return list
    return list.filter((file) => kinds.includes(fileKindOf(file.mimeType, file.originalName)))
  }, [page, kinds])

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const toggleAll = (checked: boolean) =>
    setSelected(checked ? new Set(files.map((file) => file.id)) : new Set())

  const confirmDelete = () => {
    const ids = pendingDelete ?? []
    setPendingDelete(null)
    deleteFiles.mutate(ids, {
      onSuccess: () => {
        toast.success(ids.length > 1 ? `已删除 ${ids.length} 个文件` : "已删除")
        setSelected((prev) => new Set([...prev].filter((id) => !ids.includes(id))))
        if (active && ids.includes(active.id)) setActive(null)
      },
      onError: () => toast.error("删除失败，请稍后重试")
    })
  }

  const filtering = kinds.length > 0 || search.length > 0
  const empty = !query.isLoading && files.length === 0

  return (
    <div className="@container relative flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-start gap-3 px-4 pt-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-lg">{doc.title}</h2>
            <p className="text-muted-foreground text-sm">{doc.summary}</p>
          </div>
          <Button onClick={() => setUploadOpen(true)}>
            <Upload />
            上传
          </Button>
        </header>

        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="relative @xl:w-60 w-full">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索文件名"
              aria-label="搜索文件名"
              className="pl-8"
            />
          </div>
          <KindFilter value={kinds} onChange={setKinds} />
          <div
            className="ml-auto flex items-center rounded-md border p-0.5"
            role="group"
            aria-label="显示方式"
          >
            {(
              [
                ["list", "列表", List],
                ["grid", "网格", LayoutGrid]
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                aria-label={label}
                aria-pressed={mode === key}
                onClick={() => setMode(key)}
                className={cn("rounded p-1.5 hover:bg-accent", mode === key && "bg-accent")}
              >
                <Icon className="size-4" />
              </button>
            ))}
          </div>
        </div>

        {kinds.length > 0 && (
          <p className="px-4 pb-2 text-muted-foreground text-xs">
            类型筛选只在本页 {page?.list.length ?? 0} 个文件中进行
          </p>
        )}

        {selected.size > 0 && (
          <div className="mx-4 mb-2 flex items-center gap-3 rounded-lg bg-primary/10 px-3 py-1.5 text-sm">
            <span>已选 {selected.size} 个</span>
            <Button
              size="sm"
              variant="destructive"
              disabled={deleteFiles.isPending}
              onClick={() => setPendingDelete([...selected])}
            >
              <Trash2 />
              删除
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              取消选择
            </Button>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto border-t">
          {query.isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 占位骨架没有标识
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : query.isError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-sm">
              <p className="text-muted-foreground">文件列表加载失败</p>
              <Button size="sm" variant="outline" onClick={() => query.refetch()}>
                重试
              </Button>
            </div>
          ) : empty ? (
            filtering ? (
              <p className="p-10 text-center text-muted-foreground text-sm">没有符合条件的文件</p>
            ) : (
              <EmptyState
                title="还没有文件"
                description="上传的图片、视频、文档等附件都在这里管理；导入演示时上传的文件也会出现"
                primary={{
                  label: "上传文件",
                  icon: <Upload />,
                  onClick: () => setUploadOpen(true)
                }}
              />
            )
          ) : mode === "list" ? (
            <FileList
              files={files}
              selected={selected}
              activeId={active?.id ?? null}
              onToggle={toggle}
              onToggleAll={toggleAll}
              onOpen={setActive}
            />
          ) : (
            <FileGrid
              files={files}
              selected={selected}
              activeId={active?.id ?? null}
              onToggle={toggle}
              onOpen={setActive}
            />
          )}
        </div>

        <footer className="flex items-center gap-2 border-t px-4 py-2 text-muted-foreground text-xs">
          <span className="flex-1">共 {total} 个文件</span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="上一页"
            disabled={pageNo <= 1}
            onClick={() => setPageNo((n) => n - 1)}
          >
            <ChevronLeft />
          </Button>
          <span className="tabular-nums">
            {pageNo} / {pageCount}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="下一页"
            disabled={pageNo >= pageCount}
            onClick={() => setPageNo((n) => n + 1)}
          >
            <ChevronRight />
          </Button>
        </footer>
      </div>

      {active && (
        <FileDetails
          file={active}
          onClose={() => setActive(null)}
          onDelete={() => setPendingDelete([active.id])}
          className="@3xl:static absolute inset-y-0 right-0 z-20 @3xl:shadow-none shadow-xl"
        />
      )}

      <FileUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title={
          pendingDelete && pendingDelete.length > 1
            ? `删除 ${pendingDelete.length} 个文件？`
            : "删除这个文件？"
        }
        description="删除后不可恢复；引用了它的文档将无法再显示该文件"
        confirmText="删除"
        variant="destructive"
        onConfirm={confirmDelete}
      />
    </div>
  )
}
