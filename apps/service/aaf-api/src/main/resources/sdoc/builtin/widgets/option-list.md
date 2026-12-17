---
uid: 0193f000-0000-7000-8000-00000000e004
shortCode: w-option-list
kind: widget
typeName: 组件
title: 单选列表
icon: square
summary: 一组可点选的选项，点选发出 select；选项与选中值都由文档绑定，组件不持有状态
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 单选列表

一组可点选的选项，点选发出 select；选项与选中值都由文档绑定，组件不持有状态

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.option-list",
  "tier": "atom",
  "family": "数据",
  "renderer": "OptionListWidget",
  "semantics": [
    "choice-list"
  ],
  "instructions": "从 2～8 个选项中选一个；items 绑定选项列表数据，selected 绑定交互状态，select 写回同一状态",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "items": {
        "default": [],
        "x-semantic": "choice-list",
        "description": "选项；通常绑定文档内容层，如 /content/subjects",
        "x-fit": {
          "minItems": 2,
          "maxItems": 8
        },
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "value": {
              "type": "string",
              "description": "选项的值"
            },
            "label": {
              "type": "string",
              "description": "显示名"
            }
          },
          "required": [
            "value",
            "label"
          ]
        }
      },
      "selected": {
        "description": "当前选中的值；通常绑定交互状态，如 /state/subject",
        "anyOf": [
          {
            "type": "string"
          },
          {
            "type": "null"
          }
        ]
      }
    }
  },
  "actions": {
    "select": {
      "description": "点选一项",
      "value": "所选项的 value；再次点选已选项时为 null"
    }
  }
}
```
