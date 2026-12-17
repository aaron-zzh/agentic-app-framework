---
uid: 0193f000-0000-7000-8000-0000000e0003
shortCode: tpl-meeting
kind: template
typeName: 文档模板
title: 会议记录
icon: calendar-check
summary: 会议的时间、参会人、议题、讨论要点、决议与待办
tags: []
views: [rich-text, text, source]
defaultView: rich-text
meta: {"purpose":"会议的时间、参会人、议题、讨论要点、决议与待办","category":"office","creates":{"title":"会议记录","kind":"document","typeName":"文档","icon":"calendar-check","views":["rich-text","text","source"],"defaultView":"rich-text"}}
revision: 2
---

# 会议记录

会议的时间、参会人、议题、讨论要点、决议与待办

## 内容

```json content
{
  "blocks": [
    {
      "kind": "text",
      "id": "info",
      "text": "| 时间 | 地点 | 主持人 | 记录人 |\n|---|---|---|---|\n| 　 | 　 | 　 | 　 |\n\n**参会人**："
    },
    {
      "kind": "text",
      "id": "agenda",
      "text": "### 议题\n\n1. \n2. \n3. "
    },
    {
      "kind": "text",
      "id": "notes",
      "text": "### 讨论要点\n\n- "
    },
    {
      "kind": "text",
      "id": "decisions",
      "text": "### 决议\n\n- "
    },
    {
      "kind": "text",
      "id": "todos",
      "text": "### 待办\n\n| 事项 | 负责人 | 截止 | 完成 |\n|---|---|---|---|\n| 　 | 　 | 　 | ☐ |\n| 　 | 　 | 　 | ☐ |"
    }
  ]
}
```
