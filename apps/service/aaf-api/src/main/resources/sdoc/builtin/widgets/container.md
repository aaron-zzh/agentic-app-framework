---
uid: 0193f000-0000-7000-8000-00000000e001
shortCode: w-container
kind: widget
typeName: 组件
title: 容器
icon: square
summary: 画板与座舱各区域共同的基础组件：声明上下文并与外层容器连成上下文链，按链响应右击与长按，记录所在画板与文档作为指令目标；不带样式
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 容器

画板与座舱各区域共同的基础组件：声明上下文并与外层容器连成上下文链，按链响应右击与长按，记录所在画板与文档作为指令目标；不带样式

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.container",
  "tier": "container",
  "renderer": "SenseContainer",
  "semantics": [],
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "as": {
        "default": "section",
        "description": "渲染为哪种元素",
        "type": "string",
        "enum": [
          "section",
          "aside",
          "nav",
          "div",
          "li"
        ]
      },
      "contexts": {
        "type": "array",
        "items": {
          "type": "string"
        },
        "description": "本容器的上下文键，从具体到一般，如 kind:space、doc、board、region:nav"
      },
      "boardId": {
        "description": "所在画板，环形菜单的指令投递到该画板",
        "type": "string"
      },
      "docUid": {
        "type": "string",
        "format": "doc-ref",
        "description": "对应的文档"
      },
      "anchor": {
        "description": "锚点名称：登记后可被引导层突出（向导步骤与标记按它定位），如 nav、workspace",
        "type": "string"
      }
    },
    "required": [
      "contexts"
    ]
  },
  "actions": {},
  "behaviors": {
    "contextmenu": "右击：按上下文链弹出环形工具菜单（sticky）；输入框内保留浏览器菜单",
    "longpress": "长按约 0.45 秒：按上下文链弹出环形工具菜单（press）"
  },
  "provides": {
    "contexts": "上下文链：本容器的键加在外层容器的键之前",
    "target": "指令目标：所在画板与文档，内层未声明时继承外层"
  }
}
```
