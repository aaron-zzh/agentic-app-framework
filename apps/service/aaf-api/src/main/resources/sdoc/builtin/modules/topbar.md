---
uid: 0193f000-0000-7000-8000-00000000d001
shortCode: m-topbar
kind: widget
typeName: 模块
title: 顶栏
icon: shapes
summary: 导航区的子槽，可收起：左侧命令按钮，右侧工具箱、日历、联系人、通知、属性区、主题、设置与我的
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 顶栏

导航区的子槽，可收起：左侧命令按钮，右侧工具箱、日历、联系人、通知、属性区、主题、设置与我的

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.topbar",
  "part": "导航区",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "history": {
        "default": [],
        "description": "左侧的首页、后退、前进按钮及顺序",
        "type": "array",
        "items": {
          "type": "string",
          "enum": [
            "home",
            "back",
            "forward"
          ]
        }
      },
      "homeDocUid": {
        "type": "string",
        "format": "doc-ref",
        "description": "首页按钮打开的文档；不写时回到工作区 /sdoc"
      },
      "startModules": {
        "default": [],
        "description": "左侧历史导航之后挂载的模块节点",
        "type": "array",
        "items": {}
      },
      "modules": {
        "default": [],
        "description": "右侧操作前挂载的模块节点",
        "type": "array",
        "items": {}
      },
      "actions": {
        "default": [],
        "description": "显示的操作及顺序",
        "type": "array",
        "items": {
          "type": "string"
        }
      }
    }
  }
}
```
