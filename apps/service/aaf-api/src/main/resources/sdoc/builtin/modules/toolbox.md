---
uid: 0193f000-0000-7000-8000-00000000d005
shortCode: m-toolbox
kind: widget
typeName: 模块
title: 工具箱
icon: shapes
summary: 顶栏右侧的图标下拉菜单，汇集所有能做成按钮的操作；右击画板按上下文弹出环形工具菜单；指令投递到画板，外壳操作投递到外壳
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 工具箱

顶栏右侧的图标下拉菜单，汇集所有能做成按钮的操作；右击画板按上下文弹出环形工具菜单；指令投递到画板，外壳操作投递到外壳

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.toolbox",
  "part": "工具箱",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "groups": {
        "default": [],
        "description": "下拉菜单分组：分组名与条目（键、名称、图标、命令）",
        "type": "array",
        "items": {}
      },
      "radial": {
        "default": {},
        "description": "环形菜单：上下文键 → 条目键",
        "type": "object",
        "propertyNames": {
          "type": "string"
        },
        "additionalProperties": {
          "type": "array",
          "items": {
            "type": "string"
          }
        }
      }
    }
  },
  "commands": [
    "shell.*",
    "tool.*"
  ]
}
```
