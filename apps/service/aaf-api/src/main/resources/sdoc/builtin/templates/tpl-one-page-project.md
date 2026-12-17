---
uid: 0193f000-0000-7000-8000-0000000e0001
shortCode: tpl-one-page-project
kind: template
typeName: 文档模板
title: 一页纸项目管理
icon: clipboard-list
summary: 一页看全项目：目标、任务与负责人、里程碑、风险与本周进展
tags: []
views: [rich-text, text, source]
defaultView: rich-text
meta: {"purpose":"一页看全项目：目标、任务与负责人、里程碑、风险与本周进展","category":"project","creates":{"title":"一页纸项目管理","kind":"document","typeName":"文档","icon":"clipboard-list","views":["rich-text","text","source"],"defaultView":"rich-text"}}
revision: 2
---

# 一页纸项目管理

一页看全项目：目标、任务与负责人、里程碑、风险与本周进展

## 内容

```json content
{
  "blocks": [
    {
      "kind": "text",
      "id": "info",
      "text": "| 项目名称 | 负责人 | 开始 | 结束 |\n|---|---|---|---|\n| 　 | 　 | 　 | 　 |"
    },
    {
      "kind": "text",
      "id": "goal",
      "text": "### 项目目标\n\n- 目标一：\n- 目标二：\n- 成功标准："
    },
    {
      "kind": "text",
      "id": "tasks",
      "text": "### 主要任务\n\n| 任务 | 负责人 | 开始 | 结束 | 状态 |\n|---|---|---|---|---|\n| 　 | 　 | 　 | 　 | 未开始 |\n| 　 | 　 | 　 | 　 | 进行中 |\n| 　 | 　 | 　 | 　 | 已完成 |"
    },
    {
      "kind": "text",
      "id": "milestones",
      "text": "### 里程碑\n\n| 里程碑 | 计划日期 | 实际日期 |\n|---|---|---|\n| 启动 | 　 | 　 |\n| 交付 | 　 | 　 |"
    },
    {
      "kind": "text",
      "id": "risks",
      "text": "### 风险与对策\n\n| 风险 | 影响 | 对策 | 负责人 |\n|---|---|---|---|\n| 　 | 高 / 中 / 低 | 　 | 　 |"
    },
    {
      "kind": "text",
      "id": "progress",
      "text": "### 本周进展\n\n- 已完成：\n- 下周计划：\n- 需要支持："
    }
  ]
}
```
