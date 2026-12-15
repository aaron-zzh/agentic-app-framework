---
level: Practice
layer: Model
purpose: AAF-141 课件导入前端原型的技术任务拆分，按依赖顺序排列
status: draft
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
---

# 任务：课件导入前端原型

需求与方案见 [requirement.md](requirement.md)。开发阶段例外生效：不编译、不测试、不 lint，只在必要时加单元测试（分句与时长估算、导入回滚可加）。

| 编号 | 任务 | 主要文件 | 依赖 | 状态 |
|---|---|---|---|---|
| #14101 | 本地文档仓库支持新建、更新、删除导入的文档，查询合并导入的文档；短码按用户文档规则生成 | `data/local-repo.ts`、`data/imported-docs.ts` | — | 待开始 |
| #14102 | 本地素材库：IndexedDB 存整页图，`local-asset:{id}` 经 AssetResolver 解析为 `blob:` 地址 | `data/local-assets.ts`、`runtime/resolvers.ts` | — | 待开始 |
| #14103 | 类型「课程」「课件页」的 zod 与类型文档 | `runtime/content-schemas.ts`（或 `course/course-schemas.ts`）、`data/types.ts` | — | 待开始 |
| #14104 | PDF 读取器：逐页整页图、带位置文字合并为段落、书签转章节、页面比例；文件校验与限制 | `course/pdf-deck-reader.ts` | — | 待开始 |
| #14105 | 导入流程：组装课程与课件页、导入报告、进度与取消、失败回滚；原文件经 `useFileUpload` 上传备份（与解析并行，失败不阻断，可重新备份）；导入对话框；命令 `shell.import-course` 与工具箱条目 | `course/import-course.ts`、`course/ImportCourseDialog.tsx`、`data/cockpit.ts` | #14101～#14104 | 待开始 |
| #14106 | 视图：课件页 `slide`（整页图 + 讲解稿编辑）、课程大纲 `outline`（章节、缩略图、讲解状态、导入报告） | `views/SlideView.tsx`、`views/CourseOutlineView.tsx`、`views/builtin-views.ts` | #14103 | 待开始 |
| #14107 | 串联视图 `sequence`：分句与时长估算、整体时间线、播放 / 暂停 / 翻页 / 进度条、按句字幕、可选浏览器朗读 | `views/SequenceView.tsx`、`course/narration.ts` | #14106 | 待开始 |
| #14108 | 入口与删除：应用「课程」打开「课程」目录（分区 `courses`）；画板更多菜单为课程增加「删除课程」 | `data/folders.ts` 或目录文档、`workspace/BoardMenu.tsx` | #14105 | 待开始 |
| #14109 | 文档：cockpit.md 记录课程类型、视图与本地存储；courseware-import.md 回写原型发现的模型问题；dev-log | `docs/design/sdoc/` | #14101～#14108 | 待开始 |

文件路径相对 `apps/webui/src/features/sdoc/`，最终位置以实现时与现有结构对齐为准。
