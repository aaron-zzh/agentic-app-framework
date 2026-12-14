/**
 * 工作区多画板布局：按预设排列 1～5 个画板，可拖动分隔调整大小。
 *
 * @author AaronZZH & Kiro
 */

"use client"

import { Fragment } from "react"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { BoardFrame } from "./BoardFrame"
import { useWorkspaceStore, type WorkspaceBoard } from "./workspace-store"

function BoardRow({ boards }: { boards: WorkspaceBoard[] }) {
  const focusedId = useWorkspaceStore((s) => s.focusedId)
  const focus = useWorkspaceStore((s) => s.focus)
  const closeBoard = useWorkspaceStore((s) => s.closeBoard)

  return (
    <ResizablePanelGroup orientation="horizontal" className="h-full">
      {boards.map((board, index) => (
        <Fragment key={board.id}>
          {index > 0 && <ResizableHandle className="mx-1 bg-transparent" />}
          <ResizablePanel minSize="15%">
            <BoardFrame
              board={board}
              focused={board.id === focusedId}
              onFocus={() => focus(board.id)}
              onClose={() => closeBoard(board.id)}
            />
          </ResizablePanel>
        </Fragment>
      ))}
    </ResizablePanelGroup>
  )
}

export function WorkspaceGrid() {
  const layout = useWorkspaceStore((s) => s.layout)
  const boards = useWorkspaceStore((s) => s.boards)

  if (layout !== "twoThree") {
    return <BoardRow boards={boards} />
  }

  return (
    <ResizablePanelGroup orientation="vertical" className="h-full">
      <ResizablePanel minSize="20%">
        <BoardRow boards={boards.slice(0, 2)} />
      </ResizablePanel>
      <ResizableHandle className="my-1 bg-transparent" />
      <ResizablePanel minSize="20%">
        <BoardRow boards={boards.slice(2)} />
      </ResizablePanel>
    </ResizablePanelGroup>
  )
}
