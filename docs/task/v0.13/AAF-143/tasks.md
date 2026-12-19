---
level: Practice
layer: Model
purpose: AAF-143 文档导入后端异步处理的技术任务与状态
status: draft
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
tags:
  - AAF-143
  - 导入
  - 技术任务
related:
  - design.md
  - ../../../design/sdoc/document-tech.md
  - ../../../design/sdoc/presentation.md
---

# AAF-143 文档导入任务

## 任务约束

- 设计以 [design.md](design.md) 为准，方案已于 12-14 经人类确认。
- 开发阶段例外：不编译、不测试、不 lint；必要时才加单测；SQL 只改 v700（已确认）。
- 禁兼容层：前端解析路径直接删除。

## 任务

### #14301 表与任务骨架

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）
- v700 建通用任务表 `sdoc_job`；`SdocJobService`（提交、重试、取消、查询，幂等键按所有者唯一）；`TaskHandler` 任务类型 `SDOC_JOB` 按 `kind` 路由 `SdocJobRunner`，恢复所有者上下文；`SysEventPublisher` 发 `sdoc.job.*`。代码在 `module/sdoc/job/`；失败不走队列自动重试（重试次数 0），由用户重试，队列任务 ID 含执行次数。

### #14302 处理器扩展点与读取器

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）
- `SdocImportHandler`、`SdocImportContext`、`SdocImportOutput`，按类型 lineage + 格式查找；中间结构 `Deck`；`PdfDeckReader`（PDFBox：尺寸、书签、带位置文字）、`ImageDeckReader`、`MarkdownDeckReader`。

### #14303 演示与文档处理器

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）
- 演示：移植前端 `assembleDeck`，新建（多文件合并）与追加（当前页之后）；文档：Markdown → 文本块、图片 → 图片块、PDF → 每页文本块，新建与追加。保存经 DocValidator，任务 uid 作幂等键。

### #14304 GraphQL 接口

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）
- `submitSdocImport`、`retrySdocJob`、`cancelSdocJob`、`sdocJob`、`sdocJobs(kinds, active, first)`；类型 `SdocJob`。

### #14305 前端导入窗口与命令

- **优先级**：P0
- **状态**：✅ 已完成（未编译、未运行）
- 通用命令 `doc.import` 取代 `presentation.import`，`p-import` 改为 `importers` 声明；窗口：选文件与排序、模式提示、任务列表（状态、进度、重试、打开），事件更新缓存；删除 `presentation/readers/`、`assemble.ts` 与本地副本渲染来源。

### #14306 文档同步

- **优先级**：P1
- **状态**：✅ 已完成
- 接口、表与处理器约定并入 `document-tech.md`、`presentation.md`「导入」，`courseware-import.md` 指向通用导入。
