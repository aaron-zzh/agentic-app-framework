/**
 * 流程图示例页——React Flow（@xyflow/react）基础用法
 * 路由：/examples/react-flow
 * 演示：节点拖拽、连线、缩放平移、小地图与控制栏
 */

"use client"

import {
  addEdge,
  Background,
  type Connection,
  Controls,
  type Edge,
  MiniMap,
  type Node,
  ReactFlow,
  useEdgesState,
  useNodesState
} from "@xyflow/react"
import { useCallback } from "react"
import "@xyflow/react/dist/style.css"
import { TypographyH1, TypographyMuted } from "@/components/ui/typography"

const INITIAL_NODES: Node[] = [
  { id: "start", type: "input", position: { x: 0, y: 80 }, data: { label: "开始" } },
  { id: "llm", position: { x: 220, y: 0 }, data: { label: "LLM 节点" } },
  { id: "knowledge", position: { x: 220, y: 160 }, data: { label: "知识库检索" } },
  { id: "end", type: "output", position: { x: 460, y: 80 }, data: { label: "结束" } }
]

const INITIAL_EDGES: Edge[] = [
  { id: "start-llm", source: "start", target: "llm", animated: true },
  { id: "start-knowledge", source: "start", target: "knowledge" },
  { id: "llm-end", source: "llm", target: "end" },
  { id: "knowledge-end", source: "knowledge", target: "end" }
]

export default function ReactFlowExamplePage() {
  const [nodes, , onNodesChange] = useNodesState(INITIAL_NODES)
  const [edges, setEdges, onEdgesChange] = useEdgesState(INITIAL_EDGES)

  const onConnect = useCallback(
    (connection: Connection) => setEdges((current) => addEdge(connection, current)),
    [setEdges]
  )

  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col">
      <div className="space-y-1 px-6 py-4">
        <TypographyH1>流程图</TypographyH1>
        <TypographyMuted>React Flow：拖动节点、从节点边缘拖出连线、滚轮缩放。</TypographyMuted>
      </div>
      <div className="min-h-0 flex-1 border-t">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          fitView
        >
          <Background />
          <Controls />
          <MiniMap />
        </ReactFlow>
      </div>
    </div>
  )
}
