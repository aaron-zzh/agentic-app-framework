---
level: Practice
layer: Product
purpose: 智能文档场景集成设计目录索引——各业务场景如何以使用方身份接入智能文档
status: draft
version: 1.2.0
date: 2026-12-12
author: AaronZZH & Kiro
changelog:
  - 2026-12-12 | v1.2.0 新增 S5 智能日记、S6 复习备考
  - 2026-12-12 | v1.1.0 新增 S4 导入课件生成讲解与视频课程
  - 2026-12-12 | v1.0.0 初版：迁入 AIGC 演示编排与发布
---

# 场景

本目录存放业务场景接入智能文档的集成设计。场景只经接口接入（使用方 `DocConsumerPort`、素材来源 `DocAssetSource`），智能文档本身不包含场景业务概念；概念见 [领域模型](../domain-model.md)，引擎与存储见 [文档引擎技术方案](../document-tech.md)。

| 文档 | 内容 |
|------|------|
| [aigc-publishing.md](aigc-publishing.md) | S1 AIGC 演示编排与发布到本平台：演示交付物作为文档编排、确认、发布与导出 |
| [smart-diary.md](smart-diary.md) | S5 智能日记：碎片收集、自动排版、灵感与待办、分享文案、情绪与成长报告 |
| [exam-review.md](exam-review.md) | S6 复习备考：资料整理、知识地图、记忆卡、错题与练测评、复习计划、虚拟自习室 |
| [courseware-import.md](courseware-import.md) | S4 导入 PDF / PPTX / PPT 生成课程文档：自行解析、逐页讲解、配音字幕、数字人、串联播放、在线教学与视频课程 |
