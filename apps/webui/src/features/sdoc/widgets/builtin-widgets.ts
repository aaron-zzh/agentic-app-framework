/**
 * 数字座舱内置的语义组件：按粒度分三层（见 docs/design/sdoc/cockpit.md「组件粒度」）。
 * - 容器：sense.container（区域与画板的容器，代码中直接用 SenseContainer，组件树中经 ContainerWidget）、sense.hud（大屏版式，left、center、right 槽）、sense.card（卡片）；
 * - 黑盒：自带交互或自取数据的组件，组件树只控制摆放与少量属性；
 * - 原子：sense.option-list、sense.value、sense.button，属性与动作都由文档绑定；
 * 基础语义组件（sense.*）的实现与属性 schema 在 sense-ui/widgets/，一个组件一个文件；定义文档见 data/widget-defs.ts。
 * - 语义占位：只登记能呈现的内容语义，渲染引擎（DocSurface）接入后提供实现。
 *
 * @author AaronZZH & Kiro
 */

import { createWidgetRegistry } from "../sense-ui/core/registry"
import { ButtonWidget } from "../sense-ui/widgets/button"
import { CardWidget } from "../sense-ui/widgets/card"
import { CardFlipWidget } from "../sense-ui/widgets/card-flip"
import { CardStackWidget } from "../sense-ui/widgets/card-stack"
import { ContainerWidget } from "../sense-ui/widgets/container"
import { OptionListWidget } from "../sense-ui/widgets/option-list"
import { SaveStatusWidget } from "../sense-ui/widgets/save-status"
import { ValueWidget } from "../sense-ui/widgets/value"
import {
  AgentRunStatsWidget,
  AssistantCanvasWidget,
  AssistantStatusWidget,
  LearningWeekWidget
} from "./dashboard-widgets"
import { HudLayout } from "./HudLayout"

export const builtinWidgets = createWidgetRegistry([
  { key: "sense.container", semantics: [], component: ContainerWidget },
  { key: "sense.hud", semantics: [], component: HudLayout },
  { key: "sense.card", semantics: [], component: CardWidget },
  { key: "sense.card-flip", semantics: [], component: CardFlipWidget },
  { key: "sense.card-stack", semantics: [], component: CardStackWidget },
  { key: "sense.option-list", semantics: [], component: OptionListWidget },
  { key: "sense.value", semantics: [], component: ValueWidget },
  { key: "sense.button", semantics: [], component: ButtonWidget },
  { key: "sense.save-status", semantics: [], component: SaveStatusWidget },
  { key: "aaf.assistant-canvas", semantics: [], component: AssistantCanvasWidget },
  { key: "aaf.agent-run-stats", semantics: [], component: AgentRunStatsWidget },
  { key: "sdoc.learning-week", semantics: [], component: LearningWeekWidget },
  { key: "sdoc.assistant-status", semantics: [], component: AssistantStatusWidget },
  { key: "sense.paged-doc", semantics: ["document", "template"] },
  { key: "sense.concept-map", semantics: ["knowledge"] },
  { key: "sense.space3d", semantics: ["space"] }
])
