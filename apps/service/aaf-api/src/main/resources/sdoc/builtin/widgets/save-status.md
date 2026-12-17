---
uid: 0193f000-0000-7000-8000-00000000e014
shortCode: w-save-status
kind: widget
typeName: 组件
title: 保存状态
icon: square
summary: 一枚显示文档保存状态的胶囊：已保存（刚保存时绿色对勾，之后显示几秒前）、编辑中、保存中、离线与待同步数、同步中、保存失败；宽度随文字弹性过渡（移植自 Kokonut UI Save Status，MIT）；如画板头部
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 保存状态

告诉用户「我的改动存好了没有」。状态由宿主传入，组件只负责显示与过渡：

- 从其他状态变为已保存时，绿色「已保存」停留约 1.6 秒，之后回到灰色「保存于 几秒前」，相对时间每 5 秒刷新；
- 离线时显示「离线」或「n 项待同步」，同步中显示剩余数，数字变化时上下滚动；
- 保存失败为红色，悬停显示原因。

画板头部按本文档最近一次保存与网络状态显示它（`apps/webui/src/features/sdoc/workspace/use-save-status.ts`）。

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.save-status",
  "tier": "atom",
  "family": "行动",
  "renderer": "SaveStatusWidget",
  "semantics": [],
  "instructions": "显示一份文档或一块内容的保存状态；放在标题旁或工具栏，状态由宿主按保存与网络情况传入",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "state": {
        "default": "saved",
        "description": "保存状态：已保存、编辑中、保存中、离线、同步中、保存失败",
        "type": "string",
        "enum": ["saved", "editing", "saving", "offline", "syncing", "error"]
      },
      "savedAt": {
        "description": "最近一次保存的时间（毫秒时间戳），已保存时显示「几秒前、几分钟前」",
        "type": "number"
      },
      "pending": {
        "default": 0,
        "description": "离线时待同步、同步中剩余的改动数",
        "type": "integer",
        "minimum": 0,
        "maximum": 9007199254740991
      },
      "message": {
        "description": "保存失败时悬停显示的原因",
        "type": "string"
      }
    }
  },
  "actions": {}
}
```
