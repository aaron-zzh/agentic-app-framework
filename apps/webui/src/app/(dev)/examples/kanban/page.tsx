"use client"

/**
 * 拖拽看板示例页——@dnd-kit/core + @dnd-kit/sortable
 * 路由：/examples/kanban
 * 演示：列内排序、跨列拖拽、DragOverlay 拖拽预览、键盘操作
 * @author AaronZZH & Kiro
 */

import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors
} from "@dnd-kit/core"
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical } from "lucide-react"
import { useState } from "react"
import { PageContainer } from "@/components/common/PageContainer"
import { Badge } from "@/components/ui/badge"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"
import { cn } from "@/lib/utils/cn"

type ColumnId = "todo" | "doing" | "done"

interface Task {
  id: string
  title: string
}

type Board = Record<ColumnId, Task[]>

const COLUMNS: { id: ColumnId; title: string }[] = [
  { id: "todo", title: "待办" },
  { id: "doing", title: "进行中" },
  { id: "done", title: "已完成" }
]

const INITIAL_BOARD: Board = {
  todo: [
    { id: "t1", title: "梳理示例库分类" },
    { id: "t2", title: "补充数据表格示例" },
    { id: "t3", title: "接入命令面板" }
  ],
  doing: [
    { id: "t4", title: "拖拽看板示例" },
    { id: "t5", title: "代码编辑器主题适配" }
  ],
  done: [{ id: "t6", title: "顶栏菜单合并" }]
}

/** 根据 id 找到所在列；id 本身是列 id 时直接返回 */
function findColumn(board: Board, id: string): ColumnId | undefined {
  if (id in board) return id as ColumnId
  return COLUMNS.find((c) => board[c.id].some((t) => t.id === id))?.id
}

function TaskCard({ task, overlay = false }: { task: Task; overlay?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id
  })

  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      style={overlay ? undefined : { transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex cursor-grab items-center gap-2 rounded-lg border bg-card p-3 text-sm shadow-sm active:cursor-grabbing",
        isDragging && !overlay && "opacity-40",
        overlay && "shadow-lg ring-2 ring-primary/40"
      )}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
    >
      <GripVertical className="size-4 shrink-0 text-muted-foreground" />
      {task.title}
    </div>
  )
}

function KanbanColumn({ id, title, tasks }: { id: ColumnId; title: string; tasks: Task[] }) {
  // 列本身也是放置目标，保证空列可以接收拖入的卡片
  const { setNodeRef, isOver } = useDroppable({ id })

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-h-64 flex-col gap-3 rounded-xl border bg-muted/30 p-3 transition-colors",
        isOver && "bg-accent/40"
      )}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-sm">{title}</h2>
        <Badge variant="secondary">{tasks.length}</Badge>
      </div>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </div>
      </SortableContext>
    </div>
  )
}

export default function KanbanExamplePage() {
  const [board, setBoard] = useState<Board>(INITIAL_BOARD)
  const [activeTask, setActiveTask] = useState<Task | null>(null)

  const sensors = useSensors(
    // 移动 5px 后才开始拖拽，避免误触点击
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  function handleDragStart(event: DragStartEvent) {
    const id = String(event.active.id)
    const column = findColumn(board, id)
    setActiveTask(column ? (board[column].find((t) => t.id === id) ?? null) : null)
  }

  /** 拖到另一列上方时，把卡片挪到目标列，随后列内排序交给 sortable */
  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event
    if (!over) return
    const activeId = String(active.id)
    const overId = String(over.id)
    const from = findColumn(board, activeId)
    const to = findColumn(board, overId)
    if (!from || !to || from === to) return

    setBoard((prev) => {
      const moving = prev[from].find((t) => t.id === activeId)
      if (!moving) return prev
      const overIndex = prev[to].findIndex((t) => t.id === overId)
      const insertAt = overIndex < 0 ? prev[to].length : overIndex
      return {
        ...prev,
        [from]: prev[from].filter((t) => t.id !== activeId),
        [to]: [...prev[to].slice(0, insertAt), moving, ...prev[to].slice(insertAt)]
      }
    })
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveTask(null)
    const { active, over } = event
    if (!over) return
    const activeId = String(active.id)
    const overId = String(over.id)
    const column = findColumn(board, activeId)
    if (!column || column !== findColumn(board, overId)) return

    const oldIndex = board[column].findIndex((t) => t.id === activeId)
    const newIndex = board[column].findIndex((t) => t.id === overId)
    if (newIndex < 0 || oldIndex === newIndex) return
    setBoard((prev) => ({ ...prev, [column]: arrayMove(prev[column], oldIndex, newIndex) }))
  }

  return (
    <PageContainer maxWidth="lg">
      <div className="mb-6 space-y-2">
        <TypographyH1>拖拽看板</TypographyH1>
        <TypographyMuted>
          dnd-kit 实现列内排序与跨列拖拽。也可以用键盘：聚焦卡片后按空格拾起，方向键移动，空格放下。
        </TypographyMuted>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {COLUMNS.map((column) => (
            <KanbanColumn
              key={column.id}
              id={column.id}
              title={column.title}
              tasks={board[column.id]}
            />
          ))}
        </div>
        <DragOverlay>{activeTask ? <TaskCard task={activeTask} overlay /> : null}</DragOverlay>
      </DndContext>
    </PageContainer>
  )
}
