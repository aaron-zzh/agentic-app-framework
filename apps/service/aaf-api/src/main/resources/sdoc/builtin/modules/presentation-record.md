---
uid: 0193f000-0000-7000-8000-00000000d013
shortCode: m-presentation-record
kind: widget
typeName: 模块
title: 录制视频
icon: shapes
summary: 录制插件的模块（浮层）：收到 presentation.record 时打开录制对话框，选数字人与比例，提交后端录制任务（后端待接入）
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 录制视频

录制插件的模块（浮层）：收到 presentation.record 时打开录制对话框，选数字人与比例，提交后端录制任务（后端待接入）

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.presentation-record",
  "part": "工具箱",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {}
  },
  "commands": [
    "presentation.record"
  ]
}
```
