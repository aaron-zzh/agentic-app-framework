---
level: Practice
layer: Model
purpose: AAF-143 文档导入后端异步处理的开发记录
status: draft
version: 0.1.0
date: 2026-12-14
author: AaronZZH & Kiro
---

# AAF-143 开发记录

## #14301 表与任务骨架

✅ 12-14 — 协调者

- v700 增通用任务表 sdoc_job
- SdocJobService：提交、重试、取消、查询
- SdocJobTaskHandler 按 kind 路由执行器
- 进度节流 1.5 秒，事件 sdoc.job.*
- 失败由用户重试，队列不自动重试

> **注意**：按开发阶段例外未编译、未运行。

## #14302 处理器扩展点与读取器

✅ 12-14 — developer-service

- 新包 imports：Deck、DeckReader、ImportFile
- Markdown 读取器逐行移植，附单测
- 图片读文件头取尺寸，WEBP 自解析
- PDF 用 PDFBox 3：尺寸、书签、段落
- 处理器按类型 lineage + 格式查找

> **注意**：按开发阶段例外未编译、未运行。

## #14303 演示与文档处理器

✅ 12-14 — developer-service

- 演示移植 assembleDeck，多文件合并
- 演示追加：新页插在 position 之后
- 文档：文本块、图片块、PDF 每页文本
- 写入服务增导入新建、追加两方法
- 幂等：先记 docUid，版本键为任务 uid

> **注意**：按开发阶段例外未编译、未运行。

## #14304 GraphQL 接口

✅ 12-14 — developer-service

- 提交导入、重试、取消、查询任务
- SdocJob 类型及种类、状态枚举
- 提交需新建权限，其余需读取权限
- 输入增 ratio（舞台比例），沿用前端

> **注意**：按开发阶段例外未编译、未运行。
## #14305 前端导入窗口与命令

✅ 12-14 — developer-webui

- 解析器增导入、重试、取消、读任务
- 任务查询与事件更新缓存
- doc.import 取代 presentation.import
- 通用导入窗口：选文件排序、任务列表
- 删前端读取器、组装与本地副本

> **注意**：按开发阶段例外未编译、未运行。演示当前页未取，position 暂为空。

## #14306 文档同步与补漏

✅ 12-14 — 协调者

- document-tech 改为 sdoc_job，补接口
- presentation、cockpit 命令改 doc.import
- SdocDoc 增 owned，前端提前判断追加
- 演示当前页入界面状态，追加插其后
- 文档图片改为 Markdown 文本块

> **注意**：按开发阶段例外未编译、未运行。
