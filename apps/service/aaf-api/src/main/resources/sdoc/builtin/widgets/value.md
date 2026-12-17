---
uid: 0193f000-0000-7000-8000-00000000e005
shortCode: w-value
kind: widget
typeName: 组件
title: 数值
icon: square
summary: 一行「说明 + 值」，值为空时显示占位文字
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 数值

一行「说明 + 值」，值为空时显示占位文字

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.value",
  "tier": "atom",
  "family": "文本",
  "renderer": "ValueWidget",
  "semantics": [
    "quantity",
    "ratio",
    "text"
  ],
  "instructions": "显示一个数量、比例或短文本，label 说明含义并带单位；不用于列表或分布",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "label": {
        "default": "",
        "description": "值前的说明",
        "type": "string"
      },
      "value": {
        "x-semantic": [
          "quantity",
          "ratio",
          "text"
        ],
        "description": "要显示的单个值，按文本显示；通常绑定数据"
      },
      "empty": {
        "default": "—",
        "description": "值为空时显示的文字",
        "type": "string"
      }
    }
  },
  "actions": {}
}
```
