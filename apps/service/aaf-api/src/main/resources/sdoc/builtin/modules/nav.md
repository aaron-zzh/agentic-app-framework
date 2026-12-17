---
uid: 0193f000-0000-7000-8000-00000000d002
shortCode: m-nav
kind: widget
typeName: 模块
title: 导航模块
icon: shapes
summary: 贴左通高，同 Studio 侧栏：品牌与按导航文档分组的导航项；导航项引用文档，目录在二级面板弹出列表，其他文档在焦点画板打开；导航项为命令时按其 command 经命令总线投递；右缘按钮折叠为图标栏
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 导航模块

贴左通高，同 Studio 侧栏：品牌与按导航文档分组的导航项；导航项引用文档，目录在二级面板弹出列表，其他文档在焦点画板打开；导航项为命令时按其 command 经命令总线投递；右缘按钮折叠为图标栏

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.nav",
  "part": "导航区",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "source": {
        "type": "string",
        "format": "doc-ref",
        "description": "导航区数据文档（类型为「导航」）的 uid，由数字座舱应用结构注入"
      }
    },
    "required": [
      "source"
    ]
  },
  "reads": [
    "导航",
    "目录",
    "应用"
  ],
  "commands": [
    "shell.contacts"
  ],
  "data": {
    "typeName": "导航",
    "prop": "source"
  }
}
```
