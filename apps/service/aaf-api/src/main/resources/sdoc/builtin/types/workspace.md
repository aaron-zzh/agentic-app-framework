---
uid: 0193f000-0000-7000-8000-00000000f006
shortCode: t-workspace
kind: type
typeName: 类型
title: 工作区
icon: shapes
summary: 主区域的画板：视图决定画板如何排列（bento 自由排列、panels 分栏）；内容放欢迎文档，画板排布是外壳界面状态，如数字座舱的工作区
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 工作区

主区域的画板：视图决定画板如何排列（bento 自由排列、panels 分栏）；内容放欢迎文档，画板排布是外壳界面状态，如数字座舱的工作区

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "typeName": "工作区",
  "baseKind": "document",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "welcomeDocUid": {
        "type": "string",
        "format": "doc-ref",
        "description": "工作区为空时打开的欢迎文档"
      }
    }
  },
  "views": [
    "bento",
    "panels",
    "text",
    "source"
  ]
}
```
