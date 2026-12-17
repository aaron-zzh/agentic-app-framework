---
uid: 0193f000-0000-7000-8000-00000000d004
shortCode: m-workspace
kind: widget
typeName: 模块
title: 工作区
icon: shapes
summary: 1～5 个画板的排列、焦点、打开与关闭；按工作区文档的视图自由排列或分栏
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 工作区

1～5 个画板的排列、焦点、打开与关闭；按工作区文档的视图自由排列或分栏

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.workspace",
  "part": "工作区",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "source": {
        "type": "string",
        "format": "doc-ref",
        "description": "工作区数据文档（类型为「工作区」）的 uid，由数字座舱应用结构注入"
      }
    },
    "required": [
      "source"
    ]
  },
  "reads": [
    "工作区"
  ],
  "commands": [
    "shell.layout",
    "shell.workspace-view"
  ],
  "data": {
    "typeName": "工作区",
    "prop": "source"
  }
}
```
