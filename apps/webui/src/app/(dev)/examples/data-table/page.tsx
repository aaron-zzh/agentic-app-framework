"use client"

/**
 * 数据表格示例页——TanStack Table + TanStack Virtual
 * 路由：/examples/data-table
 * 演示：一万行数据的列排序、全局筛选与虚拟滚动（只渲染可见行）
 * @author AaronZZH & Kiro
 */

import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  type SortingState,
  useReactTable
} from "@tanstack/react-table"
import { useVirtualizer } from "@tanstack/react-virtual"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { useMemo, useRef, useState } from "react"
import { PageContainer } from "@/components/common/PageContainer"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"
import { cn } from "@/lib/utils/cn"

interface EmployeeRow {
  id: number
  name: string
  dept: string
  status: string
  salary: number
  joinedAt: string
}

const ROW_COUNT = 10_000
const ROW_HEIGHT = 40

const DEPARTMENTS = ["研发", "产品", "设计", "市场", "运营", "财务"]
const STATUSES = ["在职", "试用", "离职"]

/** 生成确定性的模拟数据，服务端与客户端结果一致 */
function createRows(count: number): EmployeeRow[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1
    const year = 2015 + (n % 10)
    const month = String(1 + (n % 12)).padStart(2, "0")
    const day = String(1 + (n % 28)).padStart(2, "0")
    return {
      id: n,
      name: `员工${String(n).padStart(5, "0")}`,
      dept: DEPARTMENTS[n % DEPARTMENTS.length] ?? "研发",
      status: STATUSES[(n * 7) % STATUSES.length] ?? "在职",
      salary: 8000 + ((n * 7919) % 22000),
      joinedAt: `${year}-${month}-${day}`
    }
  })
}

const COLUMNS: ColumnDef<EmployeeRow>[] = [
  { accessorKey: "id", header: "编号", size: 80 },
  { accessorKey: "name", header: "姓名", size: 160 },
  { accessorKey: "dept", header: "部门", size: 120 },
  {
    accessorKey: "status",
    header: "状态",
    size: 100,
    cell: ({ getValue }) => {
      const status = String(getValue())
      return (
        <Badge
          variant={status === "在职" ? "default" : status === "试用" ? "secondary" : "outline"}
        >
          {status}
        </Badge>
      )
    }
  },
  {
    accessorKey: "salary",
    header: "月薪",
    size: 120,
    cell: ({ getValue }) => `¥${Number(getValue()).toLocaleString("zh-CN")}`
  },
  { accessorKey: "joinedAt", header: "入职日期", size: 140 }
]

export default function DataTableExamplePage() {
  const data = useMemo(() => createRows(ROW_COUNT), [])
  const [sorting, setSorting] = useState<SortingState>([])
  const [globalFilter, setGlobalFilter] = useState("")
  const scrollRef = useRef<HTMLDivElement>(null)

  const table = useReactTable({
    data,
    columns: COLUMNS,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel()
  })

  const rows = table.getRowModel().rows
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10
  })

  const gridTemplateColumns = table
    .getVisibleLeafColumns()
    .map((c) => `minmax(${c.getSize()}px, 1fr)`)
    .join(" ")

  return (
    <PageContainer maxWidth="lg">
      <div className="mb-6 space-y-2">
        <TypographyH1>数据表格</TypographyH1>
        <TypographyMuted>
          TanStack Table 负责排序与筛选，TanStack Virtual
          只渲染可见行。点击表头排序，在搜索框输入关键字筛选。
        </TypographyMuted>
      </div>

      <div className="mb-3 flex items-center justify-between gap-3">
        <Input
          className="max-w-xs"
          placeholder="搜索姓名、部门、状态…"
          value={globalFilter}
          onChange={(e) => setGlobalFilter(e.target.value)}
        />
        <TypographyMuted className="text-xs">
          共 {rows.length.toLocaleString("zh-CN")} / {data.length.toLocaleString("zh-CN")} 行，
          当前渲染 {rowVirtualizer.getVirtualItems().length} 行
        </TypographyMuted>
      </div>

      <div ref={scrollRef} className="h-[480px] overflow-auto rounded-lg border">
        {/* 表头：sticky 固定在滚动容器顶部 */}
        <div
          className="sticky top-0 z-10 grid border-b bg-muted/80 backdrop-blur"
          style={{ gridTemplateColumns }}
        >
          {table.getHeaderGroups().map((group) =>
            group.headers.map((header) => {
              const sorted = header.column.getIsSorted()
              return (
                <button
                  key={header.id}
                  type="button"
                  className="flex h-10 items-center gap-1 px-3 text-left font-medium text-sm hover:bg-accent/50"
                  onClick={header.column.getToggleSortingHandler()}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                  {sorted === "asc" ? (
                    <ArrowUp className="size-3.5" />
                  ) : sorted === "desc" ? (
                    <ArrowDown className="size-3.5" />
                  ) : (
                    <ArrowUpDown className="size-3.5 text-muted-foreground" />
                  )}
                </button>
              )
            })
          )}
        </div>

        {/* 表体：总高度撑开滚动条，可见行用 translateY 定位 */}
        <div className="relative" style={{ height: rowVirtualizer.getTotalSize() }}>
          {rowVirtualizer.getVirtualItems().map((virtualRow) => {
            const row = rows[virtualRow.index]
            if (!row) return null
            return (
              <div
                key={row.id}
                className={cn(
                  "absolute top-0 left-0 grid w-full items-center border-b text-sm hover:bg-accent/30",
                  virtualRow.index % 2 === 1 && "bg-muted/20"
                )}
                style={{
                  height: ROW_HEIGHT,
                  transform: `translateY(${virtualRow.start}px)`,
                  gridTemplateColumns
                }}
              >
                {row.getVisibleCells().map((cell) => (
                  <div key={cell.id} className="truncate px-3">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </PageContainer>
  )
}
