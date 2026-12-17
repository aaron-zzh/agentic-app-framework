---
uid: 0193f000-0000-7000-8000-00000000d014
shortCode: m-template-picker
kind: widget
typeName: 模块
title: 从模板新建
icon: shapes
summary: 浮层：收到 doc.new 时打开模板库对话框，按分类筛选「空间 → 模板」中的模板，点「使用」套用模板新建文档并在焦点画板打开
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 从模板新建

浮层：收到 doc.new 时打开模板库对话框，按分类筛选「空间 → 模板」中的模板，点「使用」套用模板新建文档并在焦点画板打开

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.template-picker",
  "part": "工具箱",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {}
  },
  "reads": [
    "文件夹",
    "文档模板",
    "演示模板"
  ],
  "commands": [
    "doc.new"
  ]
}
```
