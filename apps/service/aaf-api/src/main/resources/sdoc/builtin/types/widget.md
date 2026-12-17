---
uid: 0193f000-0000-7000-8000-00000000f00d
shortCode: t-widget
kind: type
typeName: 类型
title: 组件
icon: shapes
summary: 语义组件的定义：能呈现的内容语义、属性、动作、内建行为与渲染器键（或由组件树组成），如卡片轨道、文字
tags: []
views: [text, source]
defaultView: text
revision: 1
---

# 组件

语义组件的定义文档的类型。字段含义见 docs/design/sdoc/cockpit.md「定义文档标准 · 组件定义」。

- 代码实现的组件写 `renderer`（须已在语义组件注册表登记）；完全由组件树定义的组件写 `tree` 与 `uses`，两者二选一。
- `props` 是属性的 JSON Schema，由组件旁的 zod 生成，只能随组件代码更新。
- `actions` 只写经 emit 发出、文档能用 `on` 绑定的动作；组件自己处理的行为写在 `behaviors`。

## 内容

```json content
{
  "typeName": "组件",
  "baseKind": "widget",
  "contentSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "key": { "type": "string", "pattern": "^(sense|sdoc|aaf)\\.[a-z0-9-]+$", "description": "组件键，如 sense.carousel-cards" },
      "tier": { "type": "string", "enum": ["container", "atom", "composite"], "description": "实现层级：容器、原子、复合" },
      "family": { "type": "string", "description": "内容语义族；容器与装饰类不填" },
      "renderer": { "type": "string", "description": "代码实现的组件：渲染器键，与 tree 二选一" },
      "tree": { "type": "object", "description": "完全由组件树定义的组件：组件树即其实现，与 renderer 二选一" },
      "uses": { "type": "array", "items": { "type": "string" }, "description": "组件树中用到的组件键；有 tree 时必填" },
      "semantics": { "type": "array", "items": { "type": "string" }, "description": "能呈现的内容语义；只按键使用的组件为空数组" },
      "instructions": { "type": "string", "description": "给助理的使用说明" },
      "props": { "type": "object", "description": "属性的 JSON Schema（type 为 object），由 zod 生成" },
      "actions": {
        "type": "object",
        "description": "经 emit 发出的动作：动作名 → 定义，没有则为空对象",
        "additionalProperties": {
          "type": "object",
          "properties": {
            "description": { "type": "string" },
            "value": { "type": "string", "description": "动作携带的值的说明" }
          },
          "required": ["description"]
        }
      },
      "behaviors": { "type": "object", "additionalProperties": { "type": "string" }, "description": "内建行为：名称 → 说明，不经 emit、不能绑定" },
      "provides": { "type": "object", "additionalProperties": { "type": "string" }, "description": "向子组件提供的能力：名称 → 含义" },
      "slots": { "type": "object", "additionalProperties": { "type": "string" }, "description": "具名槽位：槽位名 → 含义" },
      "allowedParents": { "type": "array", "items": { "type": "string" }, "description": "只能放在哪些组件中；不写为不限" },
      "allowedChildren": { "type": "array", "items": { "type": "string" }, "description": "只能放哪些子组件；不写为不限" }
    },
    "required": ["key", "tier", "semantics", "props", "actions"],
    "oneOf": [
      { "required": ["renderer"], "not": { "required": ["tree"] } },
      { "required": ["tree", "uses"], "not": { "required": ["renderer"] } }
    ]
  },
  "views": ["text", "source"]
}
```
