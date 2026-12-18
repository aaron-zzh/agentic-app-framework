/**
 * 文档的版本历史抽屉（画板菜单「版本历史」打开，从右侧滑出）：只读查看，不提供恢复。
 * - 左栏版本时间线：版本号、「当前」徽标、来源、作者与时间，按 total 分页「加载更多」；点一个版本即设为比较目标；
 * - 右栏选基准与目标版本（默认目标为当前版本，基准为其上一版本），两个版本都经 useSdocVersionDoc 读取整份文档
 *   （当前版本也从版本接口读，保证同一拼装来源），递归按键排序后逐行比较，交给 DocumentDiffViewer 显示。
 *   抽屉较窄时（容器查询）两栏上下排列。
 * 内置文档、垃圾箱中的文档也可查看；无权读取时后端返回空页。
 *
 * @example
 * <VersionHistorySheet doc={doc} open={open} onOpenChange={setOpen} />
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { GitCompareArrows, History } from "lucide-react"
import { useMemo, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { DocumentDiffViewer } from "@/features/document/DocumentDiffViewer"
import { cn } from "@/lib/utils"
import type { SdocDocSummary } from "../data/fixtures"
import { useSdocVersionDoc, useSdocVersions } from "../data/queries"
import type { SdocVersionSource, SdocVersionSummary } from "../runtime/resolvers"
import { lineDiff, stableStringify } from "./line-diff"

const SOURCE_LABELS: Record<SdocVersionSource, string> = {
  BUILTIN: "内置",
  EDIT: "编辑",
  SOURCE: "源码",
  IMPORT: "导入",
  TEMPLATE: "模板",
  COPY: "副本"
}

function authorOf(version: SdocVersionSummary) {
  if (version.authorType === "SYSTEM") return "系统"
  return version.authorId ? `#${version.authorId}` : "用户"
}

function versionLabel(version: SdocVersionSummary) {
  return `v${version.versionNo}${version.current ? " · 当前" : ""} · ${SOURCE_LABELS[version.source] ?? version.source}`
}

interface VersionHistorySheetProps {
  doc: SdocDocSummary
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function VersionHistorySheet({ doc, open, onOpenChange }: VersionHistorySheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-3xl"
      >
        <SheetHeader className="border-b">
          <SheetTitle>版本历史</SheetTitle>
          <SheetDescription>「{doc.title}」的历史版本，只读查看与比较</SheetDescription>
        </SheetHeader>
        {/* 抽屉打开时才挂载，打开前不请求版本 */}
        {open && <VersionHistoryBody uid={doc.uid} />}
      </SheetContent>
    </Sheet>
  )
}

function VersionHistoryBody({ uid }: { uid: string }) {
  const versionsQuery = useSdocVersions(uid)
  const versions = useMemo(
    () => versionsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [versionsQuery.data]
  )
  const total = versionsQuery.data?.pages[0]?.total ?? 0
  // 用户选过的基准与目标；未选时默认目标为当前版本，基准为其上一版本（列表新版本在前，即其后一项）
  const [pickedBase, setPickedBase] = useState<number | null>(null)
  const [pickedTarget, setPickedTarget] = useState<number | null>(null)

  if (versionsQuery.isLoading) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }
  if (versionsQuery.isError) {
    return <div className="p-8 text-center text-destructive">版本历史加载失败</div>
  }
  if (versions.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>暂无版本历史</EmptyTitle>
          <EmptyDescription>文档不存在或无权查看</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const currentIndex = Math.max(
    0,
    versions.findIndex((version) => version.current)
  )
  const targetNo = pickedTarget ?? versions[currentIndex]?.versionNo ?? null
  const targetIndex = versions.findIndex((version) => version.versionNo === targetNo)
  const baseNo =
    pickedBase ??
    versions[targetIndex + 1]?.versionNo ??
    versions.find((version) => version.versionNo !== targetNo)?.versionNo ??
    null

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 @2xl:grid-cols-[220px_minmax(0,1fr)] grid-cols-1 @2xl:grid-rows-1 grid-rows-[minmax(0,12rem)_minmax(0,1fr)]">
        <aside className="min-h-0 overflow-auto @2xl:border-r border-b @2xl:border-b-0 p-3">
          <div className="mb-3 flex items-center gap-2 px-1 font-medium text-sm">
            <History className="size-4" />
            版本时间线
            <span className="text-muted-foreground text-xs">共 {total} 个</span>
          </div>
          <ul className="space-y-2">
            {versions.map((version) => (
              <li key={version.versionNo}>
                <button
                  type="button"
                  className={cn(
                    "w-full rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted/50",
                    version.versionNo === targetNo && "border-primary bg-muted/40"
                  )}
                  onClick={() => {
                    // 点一个版本设为目标，基准回到它的上一版本
                    setPickedTarget(version.versionNo)
                    setPickedBase(null)
                  }}
                >
                  <span className="flex items-center gap-2">
                    <span className="font-medium">v{version.versionNo}</span>
                    {version.current && <Badge>当前</Badge>}
                    <Badge variant="outline">
                      {SOURCE_LABELS[version.source] ?? version.source}
                    </Badge>
                  </span>
                  <span className="mt-2 block text-muted-foreground text-xs">
                    {authorOf(version)} · {new Date(version.createdAt).toLocaleString("zh-CN")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {versionsQuery.hasNextPage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mt-2 w-full"
              disabled={versionsQuery.isFetchingNextPage}
              onClick={() => void versionsQuery.fetchNextPage()}
            >
              {versionsQuery.isFetchingNextPage ? "加载中…" : "加载更多"}
            </Button>
          )}
        </aside>

        <section className="flex min-h-0 flex-col gap-3 p-3">
          {total <= 1 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border text-muted-foreground">
              只有一个版本
            </div>
          ) : (
            <VersionCompare
              uid={uid}
              versions={versions}
              baseNo={baseNo}
              targetNo={targetNo}
              onBaseChange={setPickedBase}
              onTargetChange={setPickedTarget}
            />
          )}
        </section>
      </div>
    </div>
  )
}

function VersionSelect({
  label,
  value,
  versions,
  onChange
}: {
  label: string
  value: number | null
  versions: SdocVersionSummary[]
  onChange: (versionNo: number) => void
}) {
  return (
    <div className="min-w-40 flex-1 space-y-1">
      <span className="text-muted-foreground text-xs">{label}</span>
      <Select
        value={value === null ? "" : String(value)}
        onValueChange={(next) => {
          if (next) onChange(Number(next))
        }}
      >
        <SelectTrigger aria-label={`选择${label}`} className="w-full">
          <SelectValue placeholder="选择版本">
            {(selected: string | null) => {
              const version = versions.find((item) => String(item.versionNo) === selected)
              return version ? versionLabel(version) : selected ? `v${selected}` : "选择版本"
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {versions.map((version) => (
            <SelectItem key={version.versionNo} value={String(version.versionNo)}>
              {versionLabel(version)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function VersionCompare({
  uid,
  versions,
  baseNo,
  targetNo,
  onBaseChange,
  onTargetChange
}: {
  uid: string
  versions: SdocVersionSummary[]
  baseNo: number | null
  targetNo: number | null
  onBaseChange: (versionNo: number) => void
  onTargetChange: (versionNo: number) => void
}) {
  const sameVersion = baseNo !== null && baseNo === targetNo
  const baseQuery = useSdocVersionDoc(uid, sameVersion ? null : baseNo)
  const targetQuery = useSdocVersionDoc(uid, sameVersion ? null : targetNo)
  const loading = baseQuery.isLoading || targetQuery.isLoading
  // 版本读回 null（无权或不存在）也按加载失败显示
  const failed =
    baseQuery.isError || targetQuery.isError || baseQuery.data === null || targetQuery.data === null

  const diff = useMemo(() => {
    if (baseNo === null || targetNo === null || !baseQuery.data || !targetQuery.data) {
      return undefined
    }
    return lineDiff(stableStringify(baseQuery.data), stableStringify(targetQuery.data), {
      baseVersionId: baseNo,
      targetVersionId: targetNo
    })
  }, [baseNo, targetNo, baseQuery.data, targetQuery.data])

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <VersionSelect
          label="基准版本"
          value={baseNo}
          versions={versions}
          onChange={onBaseChange}
        />
        <GitCompareArrows className="mb-2 size-4 text-muted-foreground" />
        <VersionSelect
          label="目标版本"
          value={targetNo}
          versions={versions}
          onChange={onTargetChange}
        />
      </div>
      <DocumentDiffViewer
        diff={sameVersion ? undefined : diff}
        loading={!sameVersion && loading}
        error={!sameVersion && !loading && failed}
        emptyMessage={sameVersion ? "请选择两个不同版本" : "两个版本内容相同"}
        className="min-h-60 flex-1"
      />
    </>
  )
}
