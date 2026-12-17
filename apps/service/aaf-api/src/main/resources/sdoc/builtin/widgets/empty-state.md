---
uid: 0193f000-0000-7000-8000-00000000e013
shortCode: w-empty-state
kind: widget
typeName: 组件
title: 空状态
icon: square
summary: 空白处的引导：虚线卡片叠着两张，悬停主按钮时卡片抬起；带新建与上传两个动作（移植自 Kokonut UI Empty State，MIT）；如空画板
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 空状态

空白处的引导：虚线卡片叠着两张，悬停主按钮时卡片抬起；带新建与上传两个动作（移植自 Kokonut UI Empty State，MIT）；如空画板

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.empty-state",
  "tier": "composite",
  "family": "反馈",
  "renderer": "EmptyState",
  "semantics": [],
  "instructions": "区域还没有内容时说明并给出下一步；动作不超过两个，主动作放前",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "title": {
        "default": "这里还是空的",
        "description": "标题",
        "type": "string"
      },
      "description": {
        "description": "说明",
        "type": "string"
      },
      "primaryLabel": {
        "default": "新建",
        "description": "主动作按钮文字",
        "type": "string"
      },
      "secondaryLabel": {
        "description": "次动作按钮文字；不填不显示",
        "type": "string"
      }
    }
  },
  "actions": {
    "primary": {
      "description": "主动作（如新建）"
    },
    "secondary": {
      "description": "次动作（如上传）"
    }
  }
}
```
