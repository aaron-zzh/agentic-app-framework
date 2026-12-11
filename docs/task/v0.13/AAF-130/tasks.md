---
level: Practice
layer: Model
purpose: AAF-130 知识图谱社区分层与 3D 场景对话控制演示的技术任务拆分
status: draft
version: 1.3.0
date: 2026-12-05
author: AaronZZH & Kiro
tags:
  - AAF-130
  - 技术任务
related:
  - requirement.md
  - design.md
changelog:
  - 2026-12-05 v1.3.0 | 按 architect 三审修订：演示改为默认助理 + 内置角色 + 内置通用技能；种子直接修改；租约改用 DistributedLeasePort；摘要版本表；导入前置
  - 2026-12-05 v1.2.0 | 按 architect 复审修订
  - 2026-12-05 v1.1.0 | 按 architect 首轮审查重排任务
  - 2026-12-05 v1.0.0 | 初版
---

# 技术任务：知识图谱社区分层与 3D 场景对话控制演示（AAF-130）

> 需求：[requirement.md](requirement.md)
> 设计：[design.md](design.md)
> 负责人：architect 拆分 | 创建：12-05

## 任务约束

- 🔴 高风险：设计经人类审核前不开发
- 禁兼容层：`NONE` 为默认行为；不为无 Neo4j 环境另写社区计算路径
- 接口签名变更以 design「签名变更」表为准，由协调者同步所有使用方
- schema 与 seed 未部署：直接修改 v12、v20、v21、v108，不新增迁移或补丁 seed；本地旧库需重建
- 场景控制状态只放 Zustand；场景清单走 TanStack Query
- 测试分层：developer 写 `*Test.java` 与 `*.test.ts(x)`；SQL 条件更新、租约竞争、真实 PostgreSQL/Neo4j/GDS 的验证由 tester 写 `*IT.java` / `*AcceptanceTest.java`
- 完工前 `pnpm check:affected` 全绿

## 执行顺序与依赖

1. **3D 演示先行**：#13007～#13013 只用现有混合检索，不依赖社区表。#13008 依赖 #13007；#13012 依赖 #13009、#13010、#13011。
2. **社区部分后置**：#13001～#13006 依赖 [AAF-122](../AAF-122/tasks.md) 的 #12204～#12213。两者都改 v20 和图投影，社区在本体约束后的图上聚类，先做会返工；实体合并失效挂点也在 AAF-122 #12212 中。
3. AAF-122 回填后的图重建成功时会写待重算标记（#13004），自动触发社区重算。
4. 社区联调 #13014 依赖 #13006 与 #13013，并在此时给 3D 场景知识库种子加入社区配置。

## 任务列表

### 社区分层（后端，依赖 AAF-122 #12204～#12213）

1. ✅ #13001 社区表结构与知识库配置（developer-service + developer-webui）（后端部分 ✅ 12-05；webui 部分 ✅ 12-05）
   - developer-service：v20 追加 `ai_knowledge_base` 三列与七张社区表，含复合外键、部分唯一索引与 CHECK；知识库更新接口支持 `community_enabled`、`community_search_mode`，只允许所有者与 `ADMIN_MAINTENANCE`；后端 CRUD catalog 开放两个字段，修改 `v108__knowledge_entity_def.sql` 字段声明
   - developer-webui：Studio 知识库设置增加两个配置项
   verify: 编译通过；权限校验单测；webui 单测
2. ✅ #13002 社区计算与发布（developer-service）（✅ 12-05，未编译、未测试）
   - `KnowledgeCommunityBuilder`：前置检查、GDS 投影、Leiden、`finally` 释放
   - 成员匹配、底层与上层 `summary_input_digest`、`community_chunk` 映射、事务内发布与清理
   - 所有写入带 `lease_owner` 条件；失败置 FAILED、保留标记、指数退避，GDS 不可用只记一次 WARN
   verify: 单测覆盖复用与新建、输入摘要变化生成新摘要版本、发布切换、各类跳过、失败时已发布代际摘要不变
3. ✅ #13003 社区摘要版本、计费与向量（developer-service）（✅ 12-05，未编译、未测试）
   - `KnowledgeCommunitySummarizer`：自底向上、token 预算、结构化输出、每轮上限
   - 每个社区 precheck → 调用 → 同一事务结算并写入摘要版本；幂等键见设计
   - 摘要向量挂在摘要版本上并记录 `model_id`
   verify: 单测覆盖预算截断、复用不调用不计费、重试复用已落库摘要、超上限 FAILED
4. ✅ #13004 待重算标记、调度、租约与失效（developer-service）（✅ 12-05，未编译、未测试）
   - `KnowledgeGraphProjectionService`：`projectPending` 汇总后、`rebuild` 中 `completeGraphRebuild` 成功后写标记
   - 失效挂点内联 SQL：`revokeDocument`、`setChunkEnabled`、文档重新发布旧事实失效；实体合并挂点在 AAF-122 `OntologyBackfillService` 回填事务
   - `KnowledgeCommunityScheduler`：防抖、投影追平判断、`DistributedLeasePort` 取得与续租、`requireCurrent` 守卫、BUILDING 代际认领与遗留清理
   verify: 单测覆盖防抖、投影未追平不认领、租约未取得跳过、各失效挂点写标记与 STALE
5. ✅ #13005 管理后台手动重算（developer-service）（✅ 12-05，未编译、未测试）
   - `POST /api/knowledge/bases/{id}/community/rebuild`，要求 `ADMIN_MAINTENANCE`
   - `v108__knowledge_entity_def.sql` 的 `actions` 增加"重算社区"
   verify: 单测覆盖权限拒绝与标记写入
6. ✅ #13006 检索接入 LOCAL 与 DRIFT（developer-service + developer-webui）（后端部分 ✅ 12-05；webui 部分 ✅ 12-05，未编译、未测试）
   - `AuthorizedKnowledgeBase` 增加 `communityEnabled`、`communitySearchMode`，`KnowledgeAccessScopeAdapter` 从知识库读取
   - `KnowledgeCommunityRetriever`：DRIFT 社区匹配（按 model_id 分组）与成员分块判定；LOCAL 命中分块到底层社区；stable_id 与内部 id 转换
   - `HybridSearchService`：来源过滤跳过、精排后 DRIFT 加权、LOCAL 附加、`finalScope` 复核、按知识库返回状态；`Hit.score` 保持融合分数
   - 按签名变更表逐层增加字段；`KnowledgeSearchToolHandler` 输出社区摘要
   - developer-webui：前端检索响应类型增加可选字段
   verify: 单测覆盖三种模式、五种状态、越权社区不返回、STALE 社区排除、精排后加权顺序；签名表所列测试同步修改后通过

### 3D 场景演示（先行）

7. ✅ #13007 模型、场景清单与清单接口（developer-service + developer-webui）（后端部分 ✅ 12-05；webui 部分 ✅ 12-05）
   - `RobotExpressive.glb` 放入 `apps/webui/public/models/scene3d/robot/`，记录 CC0 来源
   - 后端清单 `scene3d/robot/manifest.json`，材质、动画、供应商建模为实体
   - `GET /api/scene3d/scenes/{sceneId}/manifest`
   - 清单对应的 Markdown 文档提交到 bootstrap 资源目录，`BootstrapKnowledgeDocumentInitializer` 的 `GROUPS` 新增 3D 场景文档组
   - 清单部件名与 glb 节点名一致性校验（webui 单测，无法稳定运行时改为 Nx 脚本 target）
   verify: 一致性校验通过；接口单测
8. ✅ #13008 `scene_control` 工具（developer-service，依赖 #13007）
   - `SceneControlTool` 放 aaf-api `scene3d` 包，`@Component` 注册，`readOnly()=true`，覆盖 `description()` 与 `inputSchema()`，启动时加载全部场景清单作为白名单
   verify: 单测覆盖合法指令、未知场景、非法部件、非法动作、非法动画与材质
9. ✅ #13009 内置技能、角色、模板绑定与知识库种子（developer-service）
   - 技能 md `system.skill.scene-3d-control.md`：`toolAccessMode: RESTRICT`、`visibility: INTERNAL`、`tool: scene_control | 100`，不写 `systemBinding`
   - `v12__init_seed_data.sql`：在角色 `setval` 之后按 code 插入角色 `system.role.scene-3d`（SYSTEM、`ON_DEMAND` 绑定技能、白名单 `["scene_control"]`、绑定 3D 场景知识库）；照"企业运营助理角色挂载"块新增挂载块，同时挂到模板与已有默认副本（含 admin）
   - `v21__knowledge_seed.sql`：新增"3D 场景资产"知识库（固定 stable_id、SYSTEM_PUBLIC、所有者为平台管理员，本任务不写社区列）
   verify: 角色保存通过 AAF-129 校验；新建默认助理与 admin 默认助理都包含该角色；默认角色的有效工具不含 `scene_control`、检索范围不含该知识库（单测）
10. ✅ #13010 Chatter 透传线程 key 与 toolkit（developer-webui）
    - `ChatterProps`、`ChatterRuntime`、`runtime/chatter-runtime-state.ts`、`AgUiChatProvider` 增加可选 `threadStorageKey`、`toolkit`
    - `threadStorageKey` 替代默认线程 key；`toolkit` 与默认合并
    verify: 单测覆盖不传时与现有行为一致、独立线程 key、toolkit 合并
11. ✅ #13011 R3F 场景、store 与指令执行（developer-webui）
    - `SceneCanvas`：加载、动画混合、表情、高亮、相机聚焦、显示隐藏、换材质
    - `scene-store`：UI 状态与已执行 toolCallId
    - `scene-control-toolkit`：卡片组件在 `useEffect` 中、结果到达且 zod 复核通过后派发
    verify: 单测覆盖非法指令不执行、重复渲染只执行一次、结果未到不执行
12. ✅ #13012 Studio 工具页（developer-webui）
    - `/studio/create/tools/scene3d`：左画布、右 Chatter（`agentSkill`、独立线程 key、toolkit、隐藏工具栏）、部件树与部件卡片
    - 角色未绑定时显示提示与角色库入口：`ag-ui-runtime.tsx` 的 `classifyError` 增加 `EXECUTION_ROUTE_SKILL_NOT_AVAILABLE` 映射
    - 工具箱 `TOOLS` 增加入口卡片
    verify: `pnpm nx test webui` 通过；页面可打开并对话

### 联调、验收与文档

13. ✅ #13013 演示联调（developer-service + developer-webui，依赖 #13012）（✅ 12-10 人工冒烟：上传 GLB、导入场景配置、对话高亮/动画/读取场景信息）
    - 前置：重建数据库，管理员在 3D 场景知识库执行一次"从文档库导入"
    - 技能锁定角色、对话控制、关系问答与高亮端到端跑通
    verify: `pnpm check:affected` 全绿
14. ✅ #13014 社区联调与评测集（developer-service，依赖 #13006 与 #13013）（联调 ✅ 12-10：GDS 2.22 算出 2 层 15 个社区，LOCAL 检索附加 4～7 个摘要；种子已开启社区；评测集按人类决定取消）
    - `v21` 中 3D 场景知识库 INSERT 直接加入 `community_enabled=true`、`community_search_mode='DRIFT'`
    - 固定评测集（≥20 条相似部件定位问题与标准答案），接入 `RagEvaluationService`
    - 评测流程：同一评测集先在 `NONE` 下运行，再切到 `DRIFT` 运行并对比；据结果调整 `drift-boost`
    verify: `pnpm check:affected` 全绿；评测集可运行
15. ❌ #13015 验收测试（tester）（❌ 12-10 人类决定取消测试类任务）
    - 前置同 #13013
    - 社区：真实 PostgreSQL + Neo4j + GDS 的 `*AcceptanceTest.java` / `*IT.java`，覆盖社区 Feature 全部 AC，含租约竞争与 SQL 条件更新
    - 演示：`*.accept.test.tsx` 覆盖 3D Feature 全部 AC
    - 产出 `test-report.md`（AC 覆盖矩阵）
    verify: `pnpm acceptance:affected` 全绿
16. ✅ #13016 文档同步（协调者）（✅ 12-09 — architect）
    - `nexus-knowledge-tech.md` 社区检索改为已立项，GLOBAL 标为后续，链接本故事
    - `asset-3d-knowledge-tech.md` 补启用范围、检索模式、引擎决策与"默认助理 + 内置角色 + 内置技能"组合
    verify: 文档链接有效

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->

## 新增任务

> 开发过程中发现需要新增的任务，由开发者提出，协调者评估后写入

## 评审状态（🔴 高风险适用）

> 12-05 人类已审核通过设计 v1.3.1，可按执行顺序开工。

| 阶段 | 执行次数 | 最后执行 | 状态 | 必须 |
|------|---------|---------|------|------|
| product（需求细化） | 4 | 12-05 | 🔄 IN_PROGRESS | 🔴 是 |
| architect（技术设计） | 4 | 12-05 | ✅ CLEAR（四审修改后通过，v1.3.1 已按意见修订；待人类审核） | 🔴 是 |
| designer（UI 审查） | 0 | — | ⏳ PENDING | 涉及前端时 |
| developer（编码） | 0 | — | ⏳ PENDING | 🔴 是 |
| architect（代码审查） | 0 | — | ⏳ PENDING | 🔴 是 |
| tester（验收测试） | 0 | — | ⏳ PENDING | 🔴 是 |
| qa（过程审计） | 0 | — | ⏳ PENDING | 🔴 是 |
