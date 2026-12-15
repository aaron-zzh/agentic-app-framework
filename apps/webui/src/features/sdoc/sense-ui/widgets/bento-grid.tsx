/**
 * 便当网格（基础交互件）：把若干格子排在 columns × rows 的网格里，行高按容器高度平分，格子填满容器。
 * - 换位置：拖格子提供的把手（移动 8px 后开始，避免误触），或聚焦把手后按空格、方向键、空格；用 @dnd-kit/sortable；
 * - 调大小：拖右下角的把手，按网格吸附列数与行数；或聚焦它后按方向键（左右改列数、上下改行数）；
 * - 格子总面积超出网格时，多出的行按同样行高往下排，容器可滚动。
 * 交互参考 Kokonut UI 的 Widget Grid（MIT，https://kokonutui.com）：只经把手拖动、按列吸附、读屏播报位置；
 * 实现与样式是自己的：拖放用项目已有的 @dnd-kit，颜色用主题变量。
 * 格子内容由使用方渲染，把手作为参数交给使用方放进自己的头部（如画板头部）。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors
} from "@dnd-kit/core"
import {
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical } from "lucide-react"
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState
} from "react"
import { cn } from "@/lib/utils"

export interface BentoSpan {
  cols: number
  rows: number
}

export interface BentoItem {
  id: string
  /** 读屏与把手名称中使用的名称 */
  label: string
  span: BentoSpan
}

export interface BentoGridProps {
  items: BentoItem[]
  /** 网格列数 */
  columns?: number
  /** 填满容器高度的行数 */
  rows?: number
  /** 格子至少占的列数与行数 */
  minSpan?: number
  /** 格子间距（像素） */
  gap?: number
  /** 把 id 的格子移到 overId 的位置 */
  onMove: (id: string, overId: string) => void
  /** 调整格子大小 */
  onResize: (id: string, span: BentoSpan) => void
  /** 渲染格子内容；handle 是换位置的把手，由使用方放进自己的头部 */
  renderItem: (item: BentoItem, handle: ReactNode) => ReactNode
  className?: string
}

interface Metrics {
  colWidth: number
  rowHeight: number
}

/** 读屏的说明与播报 */
const SCREEN_READER_INSTRUCTIONS = {
  draggable: "按空格开始移动，方向键选择位置，再按空格放下，Esc 取消。"
}

function announcementsFor(items: BentoItem[]): Announcements {
  const labelOf = (id: string | number) => items.find((item) => item.id === id)?.label ?? String(id)
  const positionOf = (id: string | number) => items.findIndex((item) => item.id === id) + 1
  return {
    onDragStart: ({ active }) =>
      `已拿起${labelOf(active.id)}，在第 ${positionOf(active.id)} 个，共 ${items.length} 个`,
    onDragOver: ({ active, over }) =>
      over
        ? `${labelOf(active.id)}移到第 ${positionOf(over.id)} 个的位置`
        : `${labelOf(active.id)}不在任何位置上`,
    onDragEnd: ({ active, over }) =>
      over
        ? `${labelOf(active.id)}放在第 ${positionOf(over.id)} 个`
        : `${labelOf(active.id)}放回原处`,
    onDragCancel: ({ active }) => `已取消，${labelOf(active.id)}放回原处`
  }
}

export function BentoGrid({
  items,
  columns = 6,
  rows = 6,
  minSpan = 2,
  gap = 12,
  onMove,
  onResize,
  renderItem,
  className
}: BentoGridProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [metrics, setMetrics] = useState<Metrics | null>(null)

  // 行高按容器高度平分，列宽供调大小时按列吸附
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const measure = () => {
      setMetrics({
        colWidth: Math.max(0, (wrap.clientWidth - gap * (columns - 1)) / columns),
        rowHeight: Math.max(0, (wrap.clientHeight - gap * (rows - 1)) / rows)
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [columns, rows, gap])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) onMove(String(active.id), String(over.id))
  }

  const clamp = (span: BentoSpan): BentoSpan => ({
    cols: Math.max(minSpan, Math.min(columns, span.cols)),
    rows: Math.max(minSpan, Math.min(rows, span.rows))
  })

  return (
    <div ref={wrapRef} className={cn("h-full overflow-y-auto overflow-x-hidden", className)}>
      {metrics && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
          accessibility={{
            announcements: announcementsFor(items),
            screenReaderInstructions: SCREEN_READER_INSTRUCTIONS
          }}
        >
          <SortableContext items={items.map((item) => item.id)} strategy={rectSortingStrategy}>
            <div
              className="grid"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                gridAutoRows: `${metrics.rowHeight}px`,
                gridAutoFlow: "row dense",
                gap: `${gap}px`
              }}
            >
              {items.map((item) => (
                <BentoCell
                  key={item.id}
                  item={item}
                  metrics={metrics}
                  gap={gap}
                  clamp={clamp}
                  onResize={onResize}
                  renderItem={renderItem}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  )
}

function BentoCell({
  item,
  metrics,
  gap,
  clamp,
  onResize,
  renderItem
}: {
  item: BentoItem
  metrics: Metrics
  gap: number
  clamp: (span: BentoSpan) => BentoSpan
  onResize: (id: string, span: BentoSpan) => void
  renderItem: (item: BentoItem, handle: ReactNode) => ReactNode
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: item.id })
  const resizeRef = useRef<{ pointerId: number; x: number; y: number; span: BentoSpan } | null>(
    null
  )
  const [resizing, setResizing] = useState(false)

  const resizeTo = (span: BentoSpan) => {
    const next = clamp(span)
    if (next.cols !== item.span.cols || next.rows !== item.span.rows) onResize(item.id, next)
  }

  const onResizeDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    resizeRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, span: item.span }
    setResizing(true)
  }

  const onResizeMove = (e: PointerEvent<HTMLButtonElement>) => {
    const start = resizeRef.current
    if (!start || start.pointerId !== e.pointerId) return
    // 按网格吸附：拖过半格就换到下一格
    resizeTo({
      cols: start.span.cols + Math.round((e.clientX - start.x) / (metrics.colWidth + gap)),
      rows: start.span.rows + Math.round((e.clientY - start.y) / (metrics.rowHeight + gap))
    })
  }

  const onResizeEnd = (e: PointerEvent<HTMLButtonElement>) => {
    if (resizeRef.current?.pointerId !== e.pointerId) return
    resizeRef.current = null
    setResizing(false)
  }

  const onResizeKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step: Record<string, BentoSpan> = {
      ArrowLeft: { cols: -1, rows: 0 },
      ArrowRight: { cols: 1, rows: 0 },
      ArrowUp: { cols: 0, rows: -1 },
      ArrowDown: { cols: 0, rows: 1 }
    }
    const delta = step[e.key]
    if (!delta) return
    e.preventDefault()
    e.stopPropagation()
    resizeTo({ cols: item.span.cols + delta.cols, rows: item.span.rows + delta.rows })
  }

  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`移动${item.label}`}
      title="拖动换位置"
      className="flex h-6 w-3 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing"
    >
      <GripVertical className="size-3" />
    </button>
  )

  return (
    <div
      ref={setNodeRef}
      data-dragging={isDragging || undefined}
      className={cn(
        "group/bento relative min-h-0 min-w-0 rounded-xl transition-shadow duration-200",
        // 拿起时浮起：阴影加深并置顶
        "data-dragging:z-20 data-dragging:shadow-[0_24px_48px_-16px_rgb(0_0_0/0.3)]"
      )}
      style={{
        gridColumn: `span ${item.span.cols}`,
        gridRow: `span ${item.span.rows}`,
        // 只平移不缩放：大小不同的格子互换位置时内容不变形
        transform: CSS.Translate.toString(transform),
        transition
      }}
    >
      {renderItem(item, handle)}
      {resizing && (
        <span className="pointer-events-none absolute right-8 bottom-2 z-10 rounded-md bg-popover px-1.5 py-0.5 text-popover-foreground text-xs tabular-nums shadow-sm">
          {item.span.cols} × {item.span.rows}
        </span>
      )}
      <button
        type="button"
        aria-label={`调整${item.label}大小，现在 ${item.span.cols} 列 × ${item.span.rows} 行`}
        title="拖动调整大小"
        onPointerDown={onResizeDown}
        onPointerMove={onResizeMove}
        onPointerUp={onResizeEnd}
        onPointerCancel={onResizeEnd}
        onLostPointerCapture={onResizeEnd}
        onKeyDown={onResizeKey}
        className={cn(
          "absolute right-0.5 bottom-0.5 z-10 flex size-6 cursor-nwse-resize touch-none items-end justify-end rounded-br-xl p-1 text-muted-foreground outline-none",
          "opacity-0 pointer-coarse:opacity-100 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary group-hover/bento:opacity-100",
          resizing && "opacity-100"
        )}
      >
        <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2.5">
          <circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" />
          <circle cx="8.5" cy="3.5" r="1.1" fill="currentColor" />
          <circle cx="3.5" cy="8.5" r="1.1" fill="currentColor" />
        </svg>
      </button>
    </div>
  )
}
