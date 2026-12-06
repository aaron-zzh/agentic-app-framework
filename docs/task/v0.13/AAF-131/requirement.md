---
level: Practice
layer: Model
purpose: AAF-131 知识库 3D 资产（GLB）解析入库与资产列表预览的需求与验收标准
status: draft
version: 1.2.0
date: 2026-12-05
author: AaronZZH & Kiro
tags:
  - AAF-131
  - 3D
  - glTF
  - 知识库
related:
  - design.md
  - tasks.md
  - ../AAF-130/design.md
  - ../../../design/framework/engine/data-knowledge/asset-3d-knowledge-tech.md
  - ../../../prd/knowledge-management/knowledge-lifecycle-and-multimodal.md
changelog:
  - 2026-12-05 v1.2.0 | 按 architect 复审与人类决策修订：上传移到一期且不影响其他入口；一期"解析待上线"；原文件接口只开放 glTF；复用 AC 改为再次执行入库任务且本体不变；补完整性与本体冲突 AC
  - 2026-12-05 v1.1.0 | 按 architect 首审与人类决策修订：分期（前端预览先行）、上传放行与 50 MB 上限、仅支持直传、AC 改用节点名、重试与超限 AC 改为可执行、补实体不合并与权限 AC
  - 2026-12-05 v1.0.0 | 初版
---

# 需求：知识库 3D 资产（GLB）解析入库与资产列表预览

任务编号：AAF-131
scope_mode：selective-expansion

## 需求分析（六问）

| # | 问题 | 结论 |
|---|------|------|
| 1 | 需求还是方案？ | 需求是"3D 模型能像文档一样进入知识库，被检索、问答和预览"；GLB 解析与确定性抽取是方案 |
| 2 | 真正痛点？ | 知识库只支持文本类文档，3D 资产只能手写清单和说明文档，结构关系靠人工维护，容易出错 |
| 3 | 隐含前提？ | GLB 节点名、材质名、动画名有业务含义；供应商、总成等工程关系不在模型文件里，仍需人工补充 |
| 4 | 最窄 MVP？ | GLB 导入器 + 结构关系确定性写入事实 + 知识库内 3D 资产列表与交互预览 |
| 5 | 完整愿景成本？ | FBX/OBJ 转换、UE 导出、CAD 解析、资产属性表与精确过滤、服务端缩略图，约 6～8 周 |
| 6 | 推荐？ | 首期只做 GLB/glTF；前端预览先行，解析入库排在 AAF-122 核心之后；不新增资产表 |

## 背景

[AAF-130](../AAF-130/design.md) 的 3D 场景演示用手写清单和说明文档描述机器人结构。[3D 资产知识库技术方案](../../../design/framework/engine/data-knowledge/asset-3d-knowledge-tech.md) 提出 3D 资产按资产粒度解析后进入知识库。当前测试模型 `RobotExpressive.glb` 为 glTF 2.0 二进制格式。知识管理 PRD 中 CAD 与 3D 的支持级别为 `METADATA`，本故事把 GLB/glTF 升级为 `STRUCTURED`。

## 用户故事

作为知识库使用者，我希望把 GLB 模型上传到知识库后，系统自动解析出部件层级、材质、动画与表情等结构关系并可检索问答，同时能在知识库中以列表浏览这些 3D 资产并直接预览模型，以便不再手工维护模型说明。

## 功能点

### 一期：上传、列表与预览

- [ ] 知识库直传支持 `.glb` 与 `.gltf`：按扩展名与文件头识别，模型文件上限 50 MB；只改知识库上传，其他上传入口不放行；"从文档库导入"不支持 GLB
- [ ] 一期上传的 GLB 处理状态显示"解析待上线"
- [ ] 知识库详情页可按"全部 / 文档 / 3D 资产"筛选，3D 资产以卡片展示名称与处理状态
- [ ] 点击资产打开交互预览：旋转缩放、播放动画、切换表情、点选部件
- [ ] 预览读取原文件，按知识库读权限校验，原文件接口只开放 glTF 类型

### 二期：解析入库

- [ ] 解析内嵌资源的 `.gltf` 与 `.glb`，出节点层级、网格部件、材质、骨骼、动画驱动关系、表情、包围盒、面数
- [ ] 解析结果生成章节化文本，走现有分块、向量化与检索
- [ ] 结构关系（属于、使用、驱动、具有表情）由导入器确定性生成，不调用 LLM 抽取与 LLM 消歧
- [ ] 同名骨骼与网格、不同模型的同名部件、名称相近的部件不被合并为同一实体
- [ ] 卡片增加部件数、材质数、动画数；预览点选部件显示其材质与驱动它的动画
- [ ] 解析超出节点数或超时时，文档处理失败并显示原因；引用外部资源的 `.gltf` 明确提示不支持

## 约束条件

- PostgreSQL 是唯一真理源；结构关系写成事实，由现有投影同步到 Neo4j
- 不新增资产属性表（精确属性过滤后置）
- 确定性事实与 LLM 事实使用同一套实体、事实、证据模型与校验逻辑
- 二期依赖 AAF-122 #12204～#12213 及其新增任务"系统本体片段登记与确定性抽取来源"
- 上传放行只针对 glTF 扩展名并校验文件头，不全局放开二进制类型
- 预览复用 AAF-130 的渲染能力，不复制一套加载与渲染代码
- 需同步更新知识管理 PRD 的多模态支持矩阵（GLB/glTF 改为 `STRUCTURED`）

## 验收标准

```gherkin
Feature: 3D 资产上传、列表与预览（一期）

  Scenario: 直传 GLB
    When 用户向知识库 K 直传 RobotExpressive.glb
    Then 创建知识库文档，处理状态显示"解析待上线"

  Scenario: 上传层拒收超限与伪造文件
    When 用户直传超过 50 MB 的 .glb，或扩展名为 .glb 但文件头不是 glTF 的文件
    Then 上传被拒绝并显示原因
    And 不创建知识库文档

  Scenario: 其他上传入口不放行 GLB
    When 用户通过系统文件上传接口上传 .glb
    Then 上传被拒绝

  Scenario: 按 3D 资产筛选
    Given 知识库 K 中有 2 个 GLB 文档和 3 个 PDF 文档
    When 用户在知识库详情页选择"3D 资产"
    Then 列表只显示 2 个 GLB 文档及其处理状态

  Scenario: 交互预览
    When 用户点击一个 GLB 文档
    Then 打开预览，可旋转缩放模型
    And 可播放模型自带的动画、切换表情、点选部件

  Scenario: 无权限不可读取原文件
    Given 用户对知识库 K 没有读权限
    When 用户请求 K 中 GLB 文档的原文件
    Then 请求被拒绝

  Scenario: 原文件接口只开放 glTF
    When 用户通过该接口请求 K 中 PDF 文档的原文件
    Then 请求被拒绝

  Scenario: 3D 场景演示不受影响
    Given 共享 ModelViewer 已替换 AAF-130 的画布实现
    When 用户在 3D 场景页面对话控制机器人
    Then 行为与替换前一致

Feature: GLB 解析入库（二期）

  Background:
    Given 测试样本为 RobotExpressive.glb

  Scenario: 上传 GLB 后生成结构化知识
    Given 用户对知识库 K 有写权限
    When 用户直传 RobotExpressive.glb
    Then 文档处理完成并发布
    And 检索"Hand.L 使用什么材质"能命中描述 Hand.L 材质的分块
    And 图谱中存在"RobotExpressive/Hand.L 使用 RobotExpressive/Main"
    And 图谱中存在"RobotExpressive/Wave 驱动 RobotExpressive/Hand.R"
    And 图谱中不存在"RobotExpressive/Wave 驱动 RobotExpressive/Hand.L"

  Scenario: 结构关系不调用 LLM
    When RobotExpressive.glb 入库完成
    Then 结构事实全部来自导入器
    And 不产生 LLM 事实抽取与 LLM 实体消歧的计费记录

  Scenario: 实体不被错误合并
    Given 知识库 K 已入库 RobotExpressive.glb，并入库一个同样含 Head 部件的另一模型
    Then 骨骼 Torso 与部件 Torso 是两个实体
    And 两个模型的 Head 部件是两个实体
    And Hand.L 与 Hand.R 是两个实体

  Scenario: 内容不变时复用代际
    Given RobotExpressive.glb 已发布入库代际，且文件、导入器版本与知识库本体版本均未变
    When 在入库管道层对同一文档再次执行处理
    Then 本次处理复用已发布的代际
    And 不再写入事实

  Scenario: 结构事实不完整时不发布
    Given 某条结构三元组在证据定位或契约校验中被拒绝
    When 入库完成
    Then 文档处理失败并显示原因
    And 不发布缺少结构事实的版本

  Scenario: 本体冲突时失败
    Given 知识库 K 的本体中编码 PART 已被合并或删除
    When 用户上传 GLB 并入库
    Then 文档处理失败，提示管理员处理本体冲突
  Scenario: 解析层失败
    When 用户直传节点数超过上限的 GLB，或引用外部 .bin 的 .gltf
    Then 文档处理失败并显示具体原因
    And 不写入任何分块与事实

  Scenario: 卡片与预览展示结构信息
    When RobotExpressive.glb 入库完成
    Then 3D 资产卡片显示部件数 14、材质数 3、动画数 14
    And 预览中点选 Hand.R 显示材质 Main、Grey 与驱动它的动画 Wave
```
