---
level: Practice
layer: Model
purpose: AAF-142 模板库前端原型的技术任务拆分，按依赖顺序排列
status: draft
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
---

# 任务：模板库前端原型

设计见 [文档引擎 · 模板库](../../../design/sdoc/document-engine.md#模板库) 与 [数字座舱 · 定义文档](../../../design/sdoc/cockpit.md#定义文档)。人类于 12-14 确认方案：入口为「空间 → 模板」文件夹与「从模板新建」对话框；分类为项目管理、办公、演示、教学、数据、思维；课程、表格、思维导图显示为即将推出；富文本模板新建为普通文档。开发阶段例外生效：不编译、不测试、不 lint。

| 编号 | 任务 | 主要文件（相对 `apps/webui/src/features/sdoc/`） | 依赖 | 状态 |
|---|---|---|---|---|
| #14201 | 模型：文档元数据 meta（模板字段与来源）、类型「文档模板」 | `data/fixtures.ts`、`data/types.ts`、`runtime/content-schemas.ts` | — | 已完成（待走查） |
| #14202 | 内置模板：分类、四个文档模板、三个即将推出的模板；演示模板补元数据；「模板」文件夹 | `data/templates.ts`、`data/presentation.ts`、`data/folders.ts`、`data/local-repo.ts` | #14201 | 已完成（待走查） |
| #14203 | 套用模板新建文档：复制内容与视图层、单元 ID 重映射、记来源 | `templates/apply-template.ts`、`templates/use-templates.ts` | #14201 | 已完成（待走查） |
| #14204 | 模板库界面：模板库视图、「从模板新建」对话框、模块定义与工具箱入口 | `templates/`、`views/TemplateGalleryView.tsx`、`data/cockpit.ts`、`data/module-defs.ts`、`layouts/cockpit/cockpit-modules.tsx` | #14202、#14203 | 已完成（待走查） |
| #14205 | 文档同步：领域模型、文档引擎、cockpit.md；backlog 与 dev-log | — | 全部 | 已完成（待走查） |
