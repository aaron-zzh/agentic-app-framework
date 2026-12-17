---
uid: 0193f000-0000-7000-8000-00000000e011
shortCode: w-pull-cord
kind: widget
typeName: 组件
title: 拉绳开关
icon: square
summary: 吊灯下的拉绳：拉过一定长度切换一次，松手后晃回原位（移植自 Kokonut UI Pull Cord，MIT）；悬挂样式只有灯与绳，如画板全屏时的退出开关
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 拉绳开关

吊灯下的拉绳：拉过一定长度切换一次，松手后晃回原位（移植自 Kokonut UI Pull Cord，MIT）；悬挂样式只有灯与绳，如画板全屏时的退出开关

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.pull-cord",
  "tier": "atom",
  "family": "输入",
  "renderer": "PullCord",
  "semantics": [
    "boolean"
  ],
  "instructions": "一个开关；适合开灯、退出沉浸状态这类有趣味的切换，不适合表单中的普通开关",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "checked": {
        "description": "受控的开关状态",
        "type": "boolean"
      },
      "defaultChecked": {
        "default": true,
        "description": "非受控时的初始状态",
        "type": "boolean"
      },
      "label": {
        "default": "开关",
        "description": "开关的无障碍名称与卡片文字",
        "type": "string"
      },
      "bare": {
        "default": false,
        "description": "悬挂样式：没有卡片底与文字，只有灯与绳，不挡住下面的内容",
        "type": "boolean"
      }
    }
  },
  "actions": {
    "change": {
      "description": "切换",
      "value": "切换后的状态"
    }
  }
}
```
