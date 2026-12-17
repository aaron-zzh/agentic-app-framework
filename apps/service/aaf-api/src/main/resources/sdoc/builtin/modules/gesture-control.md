---
uid: 0193f000-0000-7000-8000-00000000d015
shortCode: m-gesture-control
kind: widget
typeName: 模块
title: 手势控制
icon: shapes
summary: 全局工具（浮层）：收到 shell.gesture 时开关摄像头手势识别（MediaPipe，本机计算）；识别到的手势以 gesture 指令投递到焦点画板，画板按当前视图定义的 gestures 转成指令，未定义的不接受
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 手势控制

全局工具（浮层）：收到 shell.gesture 时开关摄像头手势识别（MediaPipe，本机计算）；识别到的手势以 gesture 指令投递到焦点画板，画板按当前视图定义的 gestures 转成指令，未定义的不接受

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sdoc.gesture-control",
  "part": "工具箱",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {}
  },
  "commands": [
    "shell.gesture",
    "gesture"
  ]
}
```
