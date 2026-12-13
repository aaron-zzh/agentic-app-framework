/**
 * 流程图示例页——React Flow（@xyflow/react）基础用法
 * 路由：/examples/react-flow
 * 演示：节点拖拽、连线、缩放平移、小地图与控制栏；颜色跟随站点明暗主题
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
import { useTheme } from "next-themes"
import { type CSSProperties, useCallback } from "react"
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

/** 用站点主题 token 覆盖 React Flow 默认配色，明暗模式下都与页面一致 */
const FLOW_THEME_STYLE = {
  "--xy-background-color": "transparent",
  "--xy-node-background-color": "var(--card)",
  "--xy-node-color": "var(--card-foreground)",
  "--xy-node-border": "1px solid var(--border)",
  "--xy-node-boxshadow-selected": "0 0 0 1px var(--ring)",
  "--xy-handle-background-color": "var(--muted-foreground)",
  "--xy-handle-border-color": "var(--card)",
  "--xy-edge-stroke": "var(--muted-foreground)",
  "--xy-edge-stroke-selected": "var(--foreground)",
  "--xy-background-pattern-color": "var(--border)",
  "--xy-minimap-background-color": "var(--card)",
  "--xy-minimap-node-background-color": "var(--muted)",
  "--xy-controls-button-background-color": "var(--card)",
  "--xy-controls-button-background-color-hover": "var(--accent)",
  "--xy-controls-button-color": "var(--foreground)",
  "--xy-controls-button-border-color": "var(--border)"
} as CSSProperties

export default function ReactFlowExamplePage() {
  const { resolvedTheme } = useTheme()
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
          colorMode={resolvedTheme === "dark" ? "dark" : "light"}
          style={FLOW_THEME_STYLE}
          proOptions={{ hideAttribution: true }}
          fitView
        >
          <Background gap={24} size={1} />
          <Controls />
          <MiniMap pannable zoomable />
        </ReactFlow>
      </div>
    </div>
  )
}
