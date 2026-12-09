/**
 * Chatter Feature——统一对话组件
 *
 * 子模块：
 * - runtime/   运行时（AgUi / Livechat 分发）
 * - thread/    消息列表（Markdown、Reasoning、ToolCall、ActionBar 等）
 * - composer/  输入区
 * - toolbar/   工具栏
 * - layout/    布局容器（Panel、Dialog、GlobalChatter、FloatingButton）
 * - task/      canonical Task 投影、structured HITL 与恢复通知
 * - omni/      实时语音面板
 * - dnd/       拖放
 * - hooks/     hooks
 *
 * @author AaronZZH & Kiro
 */

export { Chatter } from "./Chatter"
export { ChatterComposer } from "./composer"
export { ContextChip, DraggableItem, DroppableComposer, useSemanticDraggable } from "./dnd"
export { useChatterLayoutPreference, useChatterPageSession, useTaskList } from "./hooks"
export {
  ChatterLayout as ChatterLayoutContainer,
  ChatterPanel,
  FloatingChatter,
  FloatingChatterButton,
  GlobalChatter,
  GlobalChatterDialog
} from "./layout"
export { OmniRealtimePanel } from "./omni"
export { ChatterRuntime } from "./runtime"
export { RecoveryNotification, TaskPanel, ToolConfirmOverlay } from "./task"
export { ChatterThread, MarkdownText } from "./thread"
export { ChatterToolbar } from "./toolbar"
export {
  type ChatterDropItem,
  type ChatterLayout,
  type ChatterPreset,
  type ChatterProjectContext,
  type ChatterProps,
  type ChatterTarget,
  DEFAULT_TASK_MODEL_SELECTION,
  type TaskModelSelection
} from "./types"
