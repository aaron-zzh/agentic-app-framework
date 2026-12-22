---
uid: 0193f000-0000-7000-8000-00000000d010
shortCode: m-command-line
kind: widget
typeName: 模块
title: 命令行
icon: shapes
summary: 顶栏左侧的命令按钮（Ctrl/⌘+K）打开居中命令窗，Magic 文本输入投递到焦点画板
tags: []
views: [text, source]
defaultView: text
revision: 2
---

# 命令行

顶栏左侧的命令按钮（Ctrl/⌘+K）打开居中命令窗，Magic 文本输入投递到焦点画板

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.command-line",
  "part": "命令行",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "placeholder": {
        "default": "",
        "description": "命令窗输入框的提示",
        "type": "string"
      },
      "label": {
        "default": "命令",
        "description": "顶栏命令按钮上的文字",
        "type": "string"
      },
      "shortcut": {
        "default": "mod+k",
        "description": "打开命令窗的快捷键，如 mod+k（mod 在 Mac 上为 ⌘，其他平台为 Ctrl）",
        "type": "string"
      }
    }
  }
}
```
