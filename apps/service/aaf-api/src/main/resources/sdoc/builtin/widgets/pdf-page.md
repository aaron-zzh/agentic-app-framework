---
uid: 0193f000-0000-7000-8000-00000000e101
shortCode: w-pdf-page
kind: widget
typeName: 组件
title: PDF 页
icon: square
summary: 用 pdf.js 把 PDF 的指定页等比画进框内；作页背景时为整页
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# PDF 页

用 pdf.js 把 PDF 的指定页等比画进框内；作页背景时为整页

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.pdf-page",
  "tier": "atom",
  "family": "媒体",
  "renderer": "PdfPageNode",
  "semantics": [
    "pdf"
  ],
  "instructions": "呈现 PDF 原页；绑定 pdf 单元，page 指定页码",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "page": {
        "default": 1,
        "description": "PDF 的第几页，从 1 开始",
        "type": "integer",
        "exclusiveMinimum": 0,
        "maximum": 9007199254740991
      }
    }
  },
  "actions": {}
}
```
