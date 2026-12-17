---
uid: 0193f000-0000-7000-8000-00000000d011
shortCode: m-presentation-import
kind: widget
typeName: 模块
title: 导入课件
icon: shapes
summary: 导入插件的模块（浮层）：收到 presentation.import 时打开导入对话框，选一份 PDF，上传备份并套用演示模板生成演示，完成后在焦点画板打开
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 导入课件

导入插件的模块（浮层）：收到 presentation.import 时打开导入对话框，选一份 PDF，上传备份并套用演示模板生成演示，完成后在焦点画板打开

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.presentation-import",
  "part": "工具箱",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {}
  },
  "commands": [
    "presentation.import"
  ]
}
```
