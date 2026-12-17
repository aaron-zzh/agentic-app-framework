---
uid: 0193f000-0000-7000-8000-00000000f00e
shortCode: t-module
kind: type
typeName: 类型
title: 模块
icon: shapes
summary: 由语义组件组成的高级组件的定义：所属组成部分、属性、读取的文档类型、投递或订阅的命令，如导航、工具箱、手势控制
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 模块

模块定义文档的类型。字段含义见 docs/design/sdoc/cockpit.md「定义文档标准 · 模块定义」。模块由外壳按应用结构挂载，不进 A2UI catalog；标题与摘要取自文档元数据，不在内容里重复。

## 内容

```json content
{
  "typeName": "模块",
  "baseKind": "widget",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "key": { "type": "string", "pattern": "^sdoc\\.[a-z0-9-]+$", "description": "模块键，如 sdoc.nav" },
      "part": {
        "type": "string",
        "enum": ["外壳", "导航区", "工作区", "属性区", "监控区", "命令行", "工具箱", "助理"],
        "description": "所属组成部分"
      },
      "props": { "type": "object", "description": "节点 props 的 JSON Schema，没有属性时为空对象的 schema，由 zod 生成" },
      "reads": { "type": "array", "items": { "type": "string" }, "description": "读取的文档类型，如 导航、目录、应用" },
      "commands": { "type": "array", "items": { "type": "string" }, "description": "投递或订阅的命令名" },
      "data": {
        "type": "object",
        "description": "模块经 props 引用的数据文档",
        "properties": {
          "typeName": { "type": "string", "description": "数据文档的类型" },
          "prop": { "type": "string", "description": "经哪个属性引用" }
        },
        "required": ["typeName", "prop"]
      }
    },
    "required": ["key", "part", "props"]
  },
  "views": ["text", "source"]
}
```
