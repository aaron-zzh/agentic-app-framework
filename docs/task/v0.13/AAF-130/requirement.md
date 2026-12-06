---
level: Practice
layer: Model
purpose: AAF-130 知识图谱社区分层与 3D 机器人对话控制演示的需求与验收标准
status: draft
version: 1.3.0
date: 2026-12-05
author: AaronZZH & Kiro
tags:
  - AAF-130
  - 社区检索
  - Neo4j GDS
  - 3D
  - Three.js
related:
  - design.md
  - tasks.md
  - ../../../design/framework/engine/data-knowledge/asset-3d-knowledge-tech.md
  - ../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md
changelog:
  - 2026-12-05 v1.3.0 | 按 architect 三审修订：演示改为默认助理 + 内置角色 + 内置通用技能，工具改名 scene_control，补模板角色、技能锁定、解绑提示与导入前置 AC；摘要复用 AC 改为成员与输入均不变
  - 2026-12-05 v1.2.0 | 按 architect 复审修订：社区状态按知识库返回、撤销后摘要重新生成、会话隔离与角色锁定 AC
  - 2026-12-05 v1.1.0 | 按 architect 首轮审查修订：检索模式改为服务端按知识库配置、移除 GLOBAL、补来源过滤、撤销、权限、并发与失败 AC，定位 AC 改为固定样本确定性评测
  - 2026-12-05 v1.0.0 | 初版
---

# 需求：知识图谱社区分层与 3D 机器人对话控制演示

任务编号：AAF-130
scope_mode：selective-expansion

## 需求分析（六问）

| # | 问题 | 结论 |
|---|------|------|
| 1 | 需求还是方案？ | 需求是"在大量关系复杂的 3D 资产中，用对话精准定位并操作目标"；社区分层和机器人演示是方案 |
| 2 | 真正痛点？ | 相似资产多时，单靠向量召回会返回一堆相似结果；客户需要看到"对话即可定位与控制"的直观演示 |
| 3 | 隐含前提？ | Neo4j 可安装 GDS 社区版插件；RobotExpressive.glb 的 CC0 协议可用于对外演示；资产清单把材质、动画、供应商建模为实体，关系足够体现"复杂关系" |
| 4 | 最窄 MVP？ | 社区计算 + 社区摘要 + LOCAL/DRIFT 检索；一个机器人模型 + `scene_control` 工具 + Studio 工具页 |
| 5 | 完整愿景成本？ | 真实 UE/CAD 解析、视觉向量、多模型场景、GLOBAL 汇总问答，约 6～8 周 |
| 6 | 推荐？ | 折中：社区做 LOCAL 与 DRIFT，GLOBAL 移出；3D 只做单模型演示，真实 UE/CAD 解析后置 |

## 背景

[3D 资产知识库技术方案](../../../design/framework/engine/data-knowledge/asset-3d-knowledge-tech.md) 提出用"社区分层 + 结构化过滤 + 图谱关系 + 重排"在相似资产中精准定位。社区检索在 [NexusKB 技术设计](../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md) 中仅为登记状态，要求出现具体场景后立项。本故事以 3D 机器人演示作为该场景，同时交付社区能力和可演示的前端界面。

## 用户故事

作为知识库使用者，我希望在 Studio 中通过助理对话查询并控制一个由大量部件组成的 3D 机器人，以便直观看到系统能在复杂关系的资产中精准定位目标并执行操作。

## 功能点

### 社区分层

- [ ] 社区按知识库开启（默认关闭），实体数低于阈值时跳过计算；只有所有者和管理员可改
- [ ] 检索模式 `NONE`（默认）、`LOCAL`、`DRIFT` 由服务端按知识库配置，模型和客户端不能传入
- [ ] 用 Neo4j GDS Leiden 计算多层社区，结果写回 PostgreSQL，按代际发布；没有 GDS 时计算失败、检索照常
- [ ] 社区成员与摘要输入都不变时沿用原社区与摘要，不重复调用 LLM、不重复计费
- [ ] 自底向上生成社区摘要并向量化，按知识库所有者计费
- [ ] 图投影完成、文档撤销、实体合并后标记待重算，防抖执行，多实例不重复；管理后台提供手动重算动作
- [ ] 文档撤销或实体合并后，涉及的社区在重算前不参与检索
- [ ] 请求带来源过滤时不使用社区

### 3D 场景演示

- [ ] 新增内置通用技能"3D 场景控制"和内置角色"3D 场景"，角色绑定该技能、`scene_control` 工具与 3D 场景知识库，并加入默认助理模板
- [ ] Studio 工具箱新增"3D 场景"入口，页面左侧 3D 画布、右侧助理对话；页面按技能锁定 3D 场景角色
- [ ] 加载机器人模型，支持动画播放、表情、部件高亮、相机聚焦、显示隐藏、换材质
- [ ] 部件树与部件卡片（层级、材质、关联关系），点击部件可高亮
- [ ] 助理通过 `scene_control` 工具控制画布，指令经后端与前端双重校验
- [ ] 场景清单导入知识库，助理能回答部件关系问题并在画布上标出结果

## 约束条件

- 🔴 高风险：新增表、跨前后端、超过 5 个文件、改接口签名，设计经人类审核后开发
- schema 与 seed 尚未部署，直接修改 v12、v20、v21、v108，不做回填
- PostgreSQL 是社区与摘要的唯一真理源；社区 ID 不投影到 Neo4j
- 社区不跨知识库，所有社区结果按最终授权范围复核
- 禁兼容层：`NONE` 是默认行为，不是 fallback 分支
- 场景控制状态只放 Zustand（纯 UI 状态），场景清单等服务端数据走 TanStack Query
- 模型使用 CC0 协议的 `RobotExpressive.glb`；Qt 机器人、真实 UE/CAD 解析与 GLOBAL 汇总不在本故事范围
- 依赖 AAF-122 #12204～#12213 后再做社区部分
- 演示前置：管理员在 3D 场景知识库执行一次"从文档库导入"

## 验收标准

```gherkin
Feature: 知识图谱社区分层

  Scenario: 图投影完成后自动生成社区
    Given 知识库 K 已开启社区、Neo4j 已安装 GDS，且包含至少 50 个实体
    When K 的图投影完成并超过防抖时间
    Then K 生成一个已发布的社区代际，层数不少于 1
    And 每个社区都有标题、摘要和带模型标识的摘要向量
    And 对固定样本图重复计算，社区划分结果一致

  Scenario: 未开启社区的知识库不计算
    Given 知识库 K 的 community_enabled 为 false，community_search_mode 为 DRIFT
    When K 的图投影完成
    Then 不触发社区计算，也不产生社区摘要计费
    And 检索 K 时按三路召回返回，该知识库的社区状态为 DISABLED

  Scenario: 成员与输入不变时复用社区摘要
    Given 知识库 K 已有已发布社区代际 G1
    When 在社区成员及其有效事实与证据都未改变的情况下重算社区
    Then 这些社区沿用 G1 的社区 ID 和摘要版本
    And 不产生新的社区摘要计费记录

  Scenario: 没有 GDS 时检索不受影响
    Given 知识库 K 开启了社区但 Neo4j 未安装 GDS，且 K 没有已发布社区代际
    When 社区计算执行
    Then 本次代际为 FAILED，待重算标记保留
    And 检索 K 时按三路召回返回，该知识库的社区状态为 NOT_READY

  Scenario: 摘要失败不发布半成品
    Given 社区计算过程中某个社区摘要的模型调用失败
    When 本次计算结束
    Then 本次代际为 FAILED
    And 检索继续使用上一个已发布代际及其摘要，内容不变

  Scenario: 多实例不重复计算
    Given 两个服务实例同时扫描到知识库 K 待重算
    When 两个实例都尝试认领
    Then 只有一个实例执行计算
    And 社区摘要计费只产生一次

  Scenario: LOCAL 模式附加社区上下文
    Given 知识库 K 的检索模式为 LOCAL 且已有已发布社区代际
    When 用户检索并命中 K 中的分块
    Then 结果附带命中实体所在底层社区的摘要
    And 该知识库的社区状态为 APPLIED

  Scenario: DRIFT 模式在相似部件中定位目标
    Given 3D 场景知识库检索模式为 DRIFT，场景清单已入库并完成社区计算
    And 固定评测集包含不少于 20 条"在相似部件中定位唯一部件"的问题及标准答案
    When 用 RagEvaluationService 对评测集执行检索
    Then DRIFT 模式的 Top1 命中率不低于 NONE 模式，且不低于 80%

  Scenario: 社区不越权
    Given 用户只对知识库 A 有访问权限
    When 用户检索
    Then 结果中不出现知识库 B 的社区摘要或成员

  Scenario: 带来源过滤时不使用社区
    Given 请求指定了 documentIds 来源过滤
    When 用户检索检索模式为 DRIFT 的知识库
    Then 结果中不附带社区摘要
    And 该知识库的社区状态为 SKIPPED_SOURCE_FILTER

  Scenario: 撤销文档后社区失效
    Given 社区 C 的来源包含文档 D
    When 文档 D 被撤销
    Then 社区 C 在重算前不出现在任何检索结果中
    And 知识库被标记为待重算
    And 重算后社区 C 的摘要重新生成，不再包含文档 D 的内容

  Scenario: 只有所有者和管理员能改社区配置
    Given 用户 U 不是知识库 K 的所有者，也没有 ADMIN_MAINTENANCE 权限
    When U 尝试修改 K 的社区开关、检索模式或触发手动重算
    Then 请求被拒绝

Feature: 3D 场景对话控制

  Background:
    Given 管理员已在 3D 场景知识库执行"从文档库导入"

  Scenario: 新用户与已有默认助理都包含 3D 场景角色
    Given 新注册用户 U，以及 admin 的默认助理
    When 系统为 U 创建默认助理
    Then U 与 admin 的默认助理角色中都包含"3D 场景"，且不是默认角色

  Scenario: 页面按技能锁定角色
    Given 用户打开 Studio 3D 场景页面
    When 用户发送任意消息
    Then 本次执行使用"3D 场景"角色，路由为 ROUTE_FIXED
    And "3D 场景控制"技能处于激活状态

  Scenario: 角色被解绑时提示
    Given 用户已在角色库解绑"3D 场景"角色
    When 用户在 3D 场景页面发送消息
    Then 页面提示该角色未绑定，并给出角色库入口

  Scenario: 对话控制动画
    Given 用户打开 Studio 3D 场景页面
    When 用户在对话中说"挥挥手"
    Then 助理调用 scene_control 播放 Wave 动画
    And 画布中机器人执行挥手动画

  Scenario: 问关系并在画布标出
    When 用户在 3D 场景页面问"左手由哪些部件组成"
    Then 助理回答中列出左手的组成部件并给出来源
    And 画布高亮这些部件

  Scenario: 非法指令被拒绝
    Given 模型生成了不在场景清单内的部件名或动作
    When scene_control 被调用
    Then 后端拒绝执行并返回错误说明
    And 前端画布不发生变化

  Scenario: 指令只执行一次
    Given 一条 scene_control 调用已在画布执行
    When 对话消息重新渲染
    Then 同一 toolCallId 的指令不会再次执行

  Scenario: 刷新后画布回到初始状态
    Given 画布已执行过若干 scene_control 指令
    When 用户刷新页面
    Then 画布回到初始状态，不重放历史指令

  Scenario: 默认角色对话不受影响
    Given 用户先在 3D 场景页面对话过
    When 用户回到 /studio/chat 并以默认角色对话
    Then 对话不沿用 3D 场景页面的会话
    And 可用工具中不包含 scene_control
    And 知识检索范围不包含 3D 场景知识库
```
