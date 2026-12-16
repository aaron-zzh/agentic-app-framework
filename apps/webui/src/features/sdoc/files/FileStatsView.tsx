/**
 * 文件统计（视图种类 file-stats，应用文档「文件管理」的第二个视图）：界面参考 Minimal UI 的 File 总览。
 * - 概览卡片：文件总数、占用空间、本月新增、平均大小；
 * - 上传趋势：按周、月、年的堆叠柱状图，按分类分色，值为上传字节数；
 * - 存储分布：按分类的环形图与明细（数量、占用、占比条）；
 * - 最近上传与最大文件各 5 个。
 * 后端没有统计接口，先取当前用户全部文件记录（pageSize=-1）在前端汇总（file-stats.ts）；没有容量配额，不显示「已用 / 总量」。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Upload } from "lucide-react"
import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { BaseChart, type EChartsOption } from "@/features/stats/charts/BaseChart"
import { type FileRecord, useFileRecords } from "@/lib/api/rest/system/file"
import { cn } from "@/lib/utils"
import type { ViewRenderProps } from "../runtime/view-registry"
import { EmptyState } from "../sense-ui/widgets/empty-state"
import { formatBytes } from "../sense-ui/widgets/file-upload"
import { FileUploadDialog } from "./FileUploadDialog"
import { FILE_KINDS, type FileKind } from "./file-kind"
import { FileKindIcon, FileThumb, formatTime } from "./file-parts"
import { type ActivityPeriod, summarizeFiles, uploadActivity } from "./file-stats"

/** 图表里各分类的颜色，与列表图标的颜色一致 */
const KIND_HEX: Record<FileKind, string> = {
  image: "#10b981",
  video: "#f43f5e",
  audio: "#8b5cf6",
  document: "#0ea5e9",
  archive: "#f59e0b",
  other: "#94a3b8"
}

const PERIODS: { key: ActivityPeriod; label: string }[] = [
  { key: "week", label: "周" },
  { key: "month", label: "月" },
  { key: "year", label: "年" }
]

function Card({
  title,
  action,
  className,
  children
}: {
  title?: string
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn("rounded-xl border bg-card p-4", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center gap-2">
          <h3 className="flex-1 font-medium text-sm">{title}</h3>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 font-semibold text-2xl tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-muted-foreground text-xs">{hint}</p>}
    </Card>
  )
}

function ActivityChart({ files }: { files: FileRecord[] }) {
  const [period, setPeriod] = useState<ActivityPeriod>("month")
  const option = useMemo<EChartsOption>(() => {
    const buckets = uploadActivity(files, period)
    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        valueFormatter: (value) => formatBytes(Number(value))
      },
      legend: { bottom: 0, itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11 } },
      grid: { left: 56, right: 8, top: 8, bottom: 40 },
      xAxis: {
        type: "category",
        data: buckets.map((bucket) => bucket.label),
        axisLabel: { fontSize: 10 }
      },
      yAxis: {
        type: "value",
        axisLabel: { fontSize: 10, formatter: (value: number) => formatBytes(value) },
        splitLine: { lineStyle: { opacity: 0.2 } }
      },
      series: FILE_KINDS.map((kind) => ({
        name: kind.label,
        type: "bar",
        stack: "bytes",
        barMaxWidth: 28,
        itemStyle: { color: KIND_HEX[kind.key] },
        data: buckets.map((bucket) => bucket.bytes[kind.key])
      }))
    }
  }, [files, period])

  return (
    <Card
      title="上传趋势"
      className="@3xl:col-span-2"
      action={
        <div className="flex rounded-md border p-0.5" role="group" aria-label="统计时段">
          {PERIODS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={period === item.key}
              onClick={() => setPeriod(item.key)}
              className={cn(
                "rounded px-2 py-0.5 text-xs hover:bg-accent",
                period === item.key && "bg-accent"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      }
    >
      <BaseChart option={option} className="h-64 w-full" />
    </Card>
  )
}

function StorageCard({ stats }: { stats: ReturnType<typeof summarizeFiles> }) {
  const option = useMemo<EChartsOption>(
    () => ({
      backgroundColor: "transparent",
      tooltip: {
        trigger: "item",
        valueFormatter: (value) => formatBytes(Number(value))
      },
      series: [
        {
          type: "pie",
          radius: ["62%", "86%"],
          avoidLabelOverlap: true,
          label: { show: false },
          itemStyle: { borderColor: "transparent", borderWidth: 2, borderRadius: 4 },
          data: stats.kinds
            .filter((item) => item.count > 0)
            .map((item) => ({
              name: item.label,
              value: item.bytes,
              itemStyle: { color: KIND_HEX[item.kind] }
            }))
        }
      ]
    }),
    [stats]
  )

  return (
    <Card title="存储分布">
      <div className="relative mx-auto h-44 w-44">
        <BaseChart option={option} className="h-full w-full" />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-semibold text-lg tabular-nums">{formatBytes(stats.bytes)}</span>
          <span className="text-muted-foreground text-xs">{stats.count} 个文件</span>
        </div>
      </div>
      <ul className="mt-4 space-y-3">
        {stats.kinds.map((item) => {
          const share = stats.bytes > 0 ? item.bytes / stats.bytes : 0
          return (
            <li key={item.kind} className="flex items-center gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                <FileKindIcon kind={item.kind} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="flex-1">{item.label}</span>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {formatBytes(item.bytes)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${share * 100}%`, background: KIND_HEX[item.kind] }}
                    />
                  </div>
                  <span className="w-12 text-right text-[11px] text-muted-foreground tabular-nums">
                    {item.count} 个
                  </span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

function FileRows({ title, files }: { title: string; files: FileRecord[] }) {
  return (
    <Card title={title}>
      {files.length === 0 ? (
        <p className="py-4 text-center text-muted-foreground text-xs">暂无</p>
      ) : (
        <ul className="space-y-2">
          {files.map((file) => (
            <li key={file.id} className="flex items-center gap-3">
              <FileThumb file={file} className="size-10 shrink-0 rounded-lg [&_svg]:size-5" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm" title={file.originalName}>
                  {file.originalName}
                </p>
                <p className="text-muted-foreground text-xs tabular-nums">
                  {formatBytes(file.size)} · {formatTime(file.createTime)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function FileStatsView({ doc }: ViewRenderProps) {
  const [uploadOpen, setUploadOpen] = useState(false)
  const query = useFileRecords({ pageNo: 1, pageSize: -1 })
  const files = useMemo(() => query.data?.list ?? [], [query.data])
  const stats = useMemo(() => summarizeFiles(files), [files])

  return (
    <div className="@container h-full overflow-y-auto">
      <div className="space-y-4 p-4">
        <header className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-lg">{doc.title} · 统计</h2>
            <p className="text-muted-foreground text-sm">按类型与时间汇总你上传的文件</p>
          </div>
          <Button onClick={() => setUploadOpen(true)}>
            <Upload />
            上传
          </Button>
        </header>

        {query.isLoading ? (
          <div className="grid @3xl:grid-cols-4 @xl:grid-cols-2 gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 占位骨架没有标识
              <Skeleton key={i} className="h-24 rounded-xl" />
            ))}
          </div>
        ) : query.isError ? (
          <div className="flex flex-col items-center gap-3 py-16 text-sm">
            <p className="text-muted-foreground">统计数据加载失败</p>
            <Button size="sm" variant="outline" onClick={() => query.refetch()}>
              重试
            </Button>
          </div>
        ) : stats.count === 0 ? (
          <EmptyState
            title="还没有文件"
            description="上传后这里会按类型与时间汇总数量和占用空间"
            primary={{ label: "上传文件", icon: <Upload />, onClick: () => setUploadOpen(true) }}
            className="py-16"
          />
        ) : (
          <>
            <div className="grid @3xl:grid-cols-4 @xl:grid-cols-2 gap-3">
              <StatCard label="文件总数" value={String(stats.count)} />
              <StatCard label="占用空间" value={formatBytes(stats.bytes)} />
              <StatCard
                label="本月新增"
                value={String(stats.monthCount)}
                hint={formatBytes(stats.monthBytes)}
              />
              <StatCard
                label="平均大小"
                value={formatBytes(Math.round(stats.bytes / stats.count))}
              />
            </div>
            <div className="grid @3xl:grid-cols-3 gap-3">
              <ActivityChart files={files} />
              <StorageCard stats={stats} />
            </div>
            <div className="grid @2xl:grid-cols-2 gap-3">
              <FileRows title="最近上传" files={stats.recent} />
              <FileRows title="最大文件" files={stats.largest} />
            </div>
          </>
        )}
      </div>
      <FileUploadDialog open={uploadOpen} onOpenChange={setUploadOpen} />
    </div>
  )
}
