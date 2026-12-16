---
level: Meaning
layer: Product
purpose: 智能文档（sdoc）产品与设计文档目录索引与阅读顺序
status: draft
version: 2.5.0
date: 2026-12-14
author: AaronZZH & Kiro
changelog:
  - 2026-12-14 | v2.5.0 新增演示应用设计 presentation.md；去掉重复的 cockpit.md 行
  - 2026-12-14 | v2.4.0 新增数字座舱设计 cockpit.md（组件架构与界面，由 AAF-140 需求与界面设计移入）；用户故事补 AAF-140
  - 2026-12-12 | v2.3.1 别名「智能座舱」统一改为「数字座舱」
  - 2026-12-12 | v2.3.0 aigc-publishing.md 移入场景子目录 scenario/
  - 2026-12-12 | v2.2.0 新增学记早期设计想法 idea-origin.md；领域模型与后端技术方案的内容说明随其修订更新
  - 2026-12-12 | v2.1.1 补别名：知识工作台、数字座舱
  - 2026-12-09 | v2.1.0 迁入 Sense-UI 早期构想稿；相关文档补对话交互共用设计
  - 2026-12-09 | v2.0.0 产品与设计文档统一迁至 docs/design/sdoc/：PRD、领域模型、交互、文档引擎、Sense-UI 与 AIGC 集成
  - 2026-12-09 | v1.3.0 工作台改名智能文档，目录由 workbench 迁至 sdoc
  - 2026-12-06 | v1.0.0 初版
---

# 智能文档

智能文档（别名知识工作台、数字座舱）是一切皆文档的对话生成式交互：文档是唯一真理源，画板按视图与模式组装语义组件展示文档，用户与助理通过同一套指令修改文档。`sdoc` 是它的代码名，只用于代码。本目录集中存放智能文档的产品与设计文档，需求与任务按流程规范放在 `docs/task/`。

## 文档列表

按阅读顺序排列：

| 文档 | 内容 |
|------|------|
| [prd.md](prd.md) | 产品需求：背景、概念简表、数字座舱顶层需求、验证场景与判定、分期、不做事项、风险 |
| [domain-model.md](domain-model.md) | 领域模型：分层、概念、组合约束、时空、生成链路、模型不变量、持久化性质、学记术语对照、命名，是全部概念的唯一定义处 |
| [interaction.md](interaction.md) | 交互流程、宿主与路由、分期与场景验证 |
| [cockpit.md](cockpit.md) | 数字座舱：组件架构（外壳基础设施、应用框架、渲染链路、实时协作、DSL 注入、组件即文档）与界面（布局、入口、主题、实现位置） |
| [presentation.md](presentation.md) | 在线演示应用：应用、模板、插件、模块、组件、视图定义与演示文档的组成，画板渲染链路，PDF 直接渲染、讲稿配音、数字人与录制成视频 |
| [document-engine.md](document-engine.md) | 文档引擎：文档结构、引用、模板、指令与提案、版本、协同、关系与检索 |
| [document-tech.md](document-tech.md) | 后端技术方案：`framework.engine.document`、`module.sdoc`、统一节点树存储（PG 表、动态字段、时空、Neo4j 图模型）、GraphQL 接口、视频生成 |
| [sense-ui.md](sense-ui.md) | 语义组件引擎：组件注册与匹配、视图运行时、时钟与动效、逐帧渲染 |
| [sense-ui-tech.md](sense-ui-tech.md) | 前端技术方案：`@aaf/sense-ui` 包结构、类型、指令集、`DocSurface`、逐帧渲染协议 |
| [scenario/](scenario/Readme.md) | 场景集成设计：[S1 AIGC 演示编排与发布到本平台](scenario/aigc-publishing.md)、[S4 导入课件生成讲解与视频课程](scenario/courseware-import.md)、[S5 智能日记](scenario/smart-diary.md)、[S6 复习备考](scenario/exam-review.md) |
| [sense-ui-origin.md](sense-ui-origin.md) | Sense-UI 早期构想稿：对话式交互 UI 库思路，仅作参考 |
| [idea-origin.md](idea-origin.md) | 学记早期设计想法：智能文档的愿景与功能列表原文，领域模型的来源，仅作参考 |

## 用户故事

| 编号 | 故事 | 分期 | 优先级 |
|------|------|------|--------|
| [AAF-134](../../task/v0.13/AAF-134/requirement.md) | 文档引擎与视图运行时 | 第一期 | P1 |
| [AAF-135](../../task/v0.13/AAF-135/requirement.md) | 文档编辑模式 | 第一期 | P1 |
| [AAF-139](../../task/v0.13/AAF-139/requirement.md) | 视频生成（类 Remotion） | 第一期 | P1 |
| [AAF-136](../../task/v0.13/AAF-136/requirement.md) | 助理生成与修改文档 | 后续期 | P1 |
| [AAF-137](../../task/v0.13/AAF-137/requirement.md) | 场景验证 S1：AIGC 演示编排与发布到本平台 | 后续期 | P1 |
| [AAF-138](../../task/v0.13/AAF-138/requirement.md) | 场景验证 S2：教学课件 3D 讲解页 | 后续期 | P2 |
| [AAF-140](../../task/v0.13/AAF-140/requirement.md) | 数字座舱应用框架 | 第一期 | P1 |
| [AAF-140](../../task/v0.13/AAF-140/requirement.md) | 数字座舱应用框架 | 第一期 | P1 |

## 相关文档

- [前端交互模式总体设计](../apps/webui/interaction-modes.md)：生成式交互在双模式中的定位
- [运行时事件契约](../framework/intelligent/runtime-event.md)、[ADR-005](../adr/ADR-005-agentscope-boundary-and-orchestration.md)：AG-UI 事件与助理运行时，对话卡片与提案投影依赖它们
- [AI 前端组件选型](../apps/webui/tech-design/ai-frontend-component-selection.md)：对话 UI（assistant-ui + AG-UI）
- [Copilot 插件](../apps/webui/copilot-plugin.md)：全业务 AI 辅助
- [Magic-DSL](../framework/dsl/magic-dsl.md)：指令是其命令式域的 JSON 形态
- [Content Studio 产品设计](../apps/content-studio/content-studio-design.md)：S1 沿用的交付物、作品与发布规则
- [可视化教学调研](../../prd/visual-teaching/research-summary.md)：S2 的来源
- [架构约束](../../reference/dev/architecture-constraints.md)：`module.sdoc` 边界与 v700-v799 号段