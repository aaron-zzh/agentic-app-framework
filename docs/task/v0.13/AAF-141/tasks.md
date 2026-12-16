---
level: Practice
layer: Model
purpose: AAF-141 在线演示前端原型的技术任务拆分，按依赖顺序排列
status: draft
version: 0.2.0
date: 2026-12-14
author: AaronZZH & Kiro
---

# 任务：在线演示前端原型

需求见 [requirement.md](requirement.md)，设计见 [在线演示](../../../design/sdoc/presentation.md)。开发阶段例外生效：不编译、不测试、不 lint。原「课程 + 课件页」原型（v0.2.0 的 #14101～#14108）作废，保留其中可复用的本地文档仓库与本地素材库。

| 编号 | 任务 | 主要文件（相对 `apps/webui/src/features/sdoc/`） | 依赖 | 状态 |
|---|---|---|---|---|
| #14101 | 本地新建文档、本地素材库（沿用） | `data/imported-docs.ts`、`data/local-assets.ts` | — | 已完成 |
| #14102 | 模型：内容层与分页视图的 zod 与类型 | `sense-ui/core/model/` | — | 已完成（待走查） |
| #14103 | 时间线与动效：编译分页视图、定位、分句估时；动效与转场预设求值 | `sense-ui/core/timeline/`、`sense-ui/motion/` | #14102 | 已完成（待走查） |
| #14104 | 分页播放器与节点组件（pdf-page、text、image、caption、avatar）、实时时钟、播放控件；宿主注入素材读取 | `sense-ui/paged/`、`sense-ui/core/provider.tsx` | #14103 | 已完成（待走查） |
| #14105 | 定义文档：应用、模板、三个插件、三个模块、六个组件、两个视图定义、四个类型、示例演示与「示例」文件夹 | `data/presentation.ts`、`data/module-defs.ts`、`data/widget-defs.ts`、`data/types.ts`、`data/folders.ts` | #14102 | 已完成（待走查） |
| #14106 | 视图接线：分页视图、大纲视图；数字人形象取助理关联的数字人 | `views/PresentationView.tsx`、`views/PresentationOutlineView.tsx`、`presentation/use-presenter.ts` | #14104、#14105 | 已完成（待走查） |
| #14107 | 导入插件：PDF 读取、套用模板、上传备份、导入记录、导入对话框 | `presentation/` | #14105 | 已完成（待走查） |
| #14108 | 剪辑插件：时间线面板、改讲稿、按句配音 | `presentation/TimelinePanel.tsx`、`presentation/narrate.ts` | #14106 | 已完成（待走查） |
| #14109 | 录制插件：录制对话框（后端待接入） | `presentation/RecordDialog.tsx` | #14105 | 已完成（待走查） |
| #14110 | 清理旧原型；文档同步（cockpit.md、领域模型、S4）；dev-log | — | 全部 | 已完成（待走查） |
