---
uid: 0193f000-0000-7000-8000-00000000d009
shortCode: m-app-launcher
kind: widget
typeName: 模块
title: 应用列表
icon: shapes
summary: 内置应用（智能模板）与挂载入口
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 应用列表

内置应用（智能模板）与挂载入口

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.app-launcher",
  "part": "导航区",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "apps": {
        "default": [],
        "description": "列出的应用键及顺序",
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  },
  "reads": [
    "应用"
  ]
}
```
