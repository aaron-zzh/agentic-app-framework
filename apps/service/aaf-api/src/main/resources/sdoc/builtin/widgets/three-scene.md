---
uid: 0193f000-0000-7000-8000-00000000e108
shortCode: w-three-scene
kind: widget
typeName: 组件
title: 三维场景
icon: square
summary: 用 React Three Fiber 渲染内置三维场景：旋转方块（悬停变色、点击放大）或飞鸟模型群（振翅动画），可拖动旋转视角；实时特效，录制时需换成按时间求值的版本
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 三维场景

用 React Three Fiber 渲染内置三维场景：旋转方块（悬停变色、点击放大）或飞鸟模型群（振翅动画），可拖动旋转视角；实时特效，录制时需换成按时间求值的版本

## 内容

<!-- 本目录 Markdown 为内置文档的唯一来源；其中由 zod 生成的 schema（组件与模块的 props、类型与视图的 schema）须与代码一致，见 apps/webui/src/features/sdoc/data/builtin-docs.test.ts -->

```json content
{
  "key": "sense.three-scene",
  "tier": "atom",
  "family": "媒体",
  "renderer": "ThreeScene",
  "semantics": [
    "model"
  ],
  "instructions": "在框内呈现三维场景；preset 选内置场景，birds 需在 models 中给出模型地址",
  "props": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "preset": {
        "type": "string",
        "enum": [
          "boxes",
          "birds"
        ],
        "description": "内置场景：boxes 为四个旋转方块（点击放大、悬停变色），birds 为一群播放动画的飞鸟模型"
      },
      "models": {
        "default": [],
        "description": "场景用到的模型地址（birds 依次为鹳、鹦鹉、火烈鸟的 glb），经宿主的素材解析取得 URL",
        "type": "array",
        "items": {
          "type": "string"
        }
      },
      "count": {
        "default": 10,
        "description": "birds 的数量",
        "type": "integer",
        "minimum": 1,
        "maximum": 30
      },
      "controls": {
        "default": true,
        "description": "是否可拖动旋转、滚轮缩放视角",
        "type": "boolean"
      }
    },
    "required": [
      "preset"
    ]
  },
  "actions": {}
}
```
