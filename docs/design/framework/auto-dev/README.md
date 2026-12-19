---
level: Practice
layer: Model
purpose: 自动开发设计目录索引
status: draft
version: 1.0.0
date: 2026-12-17
author: AaronZZH
---

# 自动开发

本目录描述 AAF 如何用 kiro-cli 在本地自动完成开发，以及框架自开发的设计立场。

| 文档 | 说明 |
|---|---|
| [auto-dev.md](auto-dev.md) | 功能设计：项目、任务、会话，任务拆分与并发规则，授权与安全，座舱与助理中的呈现 |
| [auto-dev-tech.md](auto-dev-tech.md) | 技术方案：经 ACP 对接 kiro-cli，独立数据库，调度器，工作区隔离，接口与预研清单 |
| [dev-capability.md](dev-capability.md) | 开发时能力：自开发与自进化的区别，两类开发对象，业务运行时四层 |

## 与其他目录的关系

- 呈现位置在智能文档座舱，见 [数字座舱设计](../../sdoc/cockpit.md)。
- 元引擎与自进化见 [引擎设计](../engine/meta/)。
