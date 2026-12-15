/**
 * 工作区的自由排列视图（bento）：画板排在 6 × 6 的便当网格里填满工作区。
 * 拖画板头部的把手换位置，拖右下角调整宽高（按网格吸附）；顺序与大小记在工作区界面状态，未调整过的画板按布局预设。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { BentoGrid, type BentoItem } from "../sense-ui/widgets/bento-grid"
import { BoardFrame } from "./BoardFrame"
import {
  BENTO_COLUMNS,
  BENTO_MIN_SPAN,
  BENTO_ROWS,
  spanOf,
  useWorkspaceStore
} from "./workspace-store"

export function BentoWorkspace() {
  const layout = useWorkspaceStore((s) => s.layout)
  const boards = useWorkspaceStore((s) => s.boards)
  const focusedId = useWorkspaceStore((s) => s.focusedId)
  const focus = useWorkspaceStore((s) => s.focus)
  const closeBoard = useWorkspaceStore((s) => s.closeBoard)
  const moveBoard = useWorkspaceStore((s) => s.moveBoard)
  const resizeBoard = useWorkspaceStore((s) => s.resizeBoard)

  const items: BentoItem[] = boards.map((board, index) => ({
    id: board.id,
    label: `画板 ${index + 1}`,
    span: spanOf(board, index, layout)
  }))

  return (
    <BentoGrid
      items={items}
      columns={BENTO_COLUMNS}
      rows={BENTO_ROWS}
      minSpan={BENTO_MIN_SPAN}
      gap={8}
      onMove={moveBoard}
      onResize={resizeBoard}
      renderItem={(item, handle) => {
        const board = boards.find((b) => b.id === item.id)
        if (!board) return null
        return (
          <BoardFrame
            board={board}
            focused={board.id === focusedId}
            onFocus={() => focus(board.id)}
            onClose={() => closeBoard(board.id)}
            dragHandle={handle}
          />
        )
      }}
    />
  )
}
