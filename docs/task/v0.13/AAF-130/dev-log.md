# 开发记录：知识图谱社区分层与 3D 机器人对话控制演示（AAF-130）

执行者：AI/coordinator

## 实现文件

| 文件 | 说明 |
|------|------|

## 实现决策

- 社区按知识库开启，默认关闭（12-05）
- 计算引擎仅用 Neo4j GDS 社区版，无 Neo4j 时社区能力关闭（12-05）
- 3D 模型用 RobotExpressive.glb，Qt `.mesh` 不直接加载（12-05）
- 演示先行；社区待 AAF-122 本体核心完成后做（12-05）
- 首轮审查不通过，按意见修订设计 v1.1.0（12-05）
  - 计费改知识库级；检索模式由服务端配置
  - 社区表拆身份与代际；向量记 model_id
  - DRIFT 改加权；GLOBAL 移出
  - 工具与清单移 aaf-api；专用角色激活技能
- 复审不通过，修订设计 v1.2.0（12-05）
  - 摘要复用加输入摘要，防撤销残留
  - 专用助理同传角色，独立线程 key
  - DRIFT 改精排后加权；预生成社区分块映射
  - 续租复用现有机制；认领前须投影追平
- 三审 B1：专用助理无法执行（12-05）
  - 改默认助理+内置角色+通用技能
  - 页面传技能锁定角色，免助理 ID
  - 种子未部署，直接改 v12/v21
  - 租约改 DistributedLeasePort
  - 摘要拆版本表；导入改管理员一次
- 四审修改后通过，修订 v1.3.1（12-05）
  - 角色挂载照企业运营助理块，含 admin
  - 初始化器加文档组；工具补 inputSchema

## 注意事项

- 设计待人类审核，审核前不开发

## #13007 模型、场景清单与清单接口（后端部分）

✅ 12-05 — developer-service

- 清单 `scene3d/robot/manifest.json`，14 部件 key 同 glb 节点
- `SceneManifestRegistry` 启动加载并校验引用，接口与工具共用
- `GET /api/scene3d/scenes/{sceneId}/manifest`，未知场景 404
- 知识文档 `bootstrap/scene3d/robot-assets.md`，初始化器加 0302 组
- 决策：replaces 记旧版本 `{key}@{version}`，非部件 key

## #13008 scene_control 工具

✅ 12-05 — developer-service

- `SceneControlTool` 只读，按清单校验场景、部件、动画、表情、材质
- 每动作只收所需参数，缺参或多参均拒绝
- 输出指令 JSON，无值字段省略，targets 去重保序

## #13009 内置技能、角色、模板绑定与知识库种子

✅ 12-05 — developer-service

- 技能 `system.skill.scene-3d-control.md`，RESTRICT，仅 scene_control
- v12 角色 `system.role.scene-3d` 归"通用"分类，挂模板与默认副本，sort 60
- v21 知识库"3D 场景资产"0302，SYSTEM_PUBLIC，归 admin
- 种子契约单测：必需工具 ⊆ 白名单；scene_control 仅此角色持有

> **问题**：全量 `pnpm nx test service` 唯一失败为 `AigcSnippetProvisioningListenerTest`（期望 4 实得 8），本次未改该模块，属既有问题；spotless 对 `PublicEndpointBearerTokenResolver`、`SecurityConfig` 有既有格式漂移，未随本任务提交。
## #13007 模型、场景清单与清单接口（前端部分）

✅ 12-05 — developer-webui

- 模型目录加 README：three.js RobotExpressive，Tomás Laulhé，CC0
- 一致性单测直接解析 glb JSON chunk，不依赖 GLTFLoader
- 校验部件节点、部件材质、动画、表情、材质 key 均在模型中

## #13010 Chatter 透传线程 key 与 toolkit

✅ 12-05 — developer-webui

- `threadStorageKey`、`toolkit` 自 ChatterProps 经 ChatterRuntime 透传至 AgUiChatProvider
- 线程 key 与 toolkit 合并规则收于 `chatter-runtime-state.ts`；不传时行为不变
- 线程 key 参与 Provider 重建 key，切换即重建线程
- `classifyError` 映射 7003014；并写运行记录 `ROUTE_SKILL_NOT_AVAILABLE` 供页面提示

## #13011 R3F 场景、store 与指令执行

✅ 12-05 — developer-webui

- `SceneCanvas`：按 glTF 节点索引绑定部件，SkeletonUtils 克隆、材质逐网格克隆
- 非循环动画 LoopOnce，结束回 Idle；表情 morph 平滑过渡；CameraControls 框选聚焦
- `scene-store` 只存 UI 状态；动画、相机带序号，同指令可重播
- 卡片于 useEffect 内复核后派发，toolCallId 去重；未挂载只显示卡片，挂载后不补执行
- 清单经 `lib/api/rest/scene3d.ts` 的 `useSceneManifest` 取得

> **问题**：模型骨骼与网格同名（如 Torso、Head），且 three 去掉节点名中的 "."，按名称查找部件不可靠 → 改用 `parser.associations` 的节点索引，再按子节点路径映射到克隆体。

## #13012 Studio 工具页

✅ 12-05 — developer-webui

- `/studio/create/tools/scene3d`：左画布 + 快捷动画/表情 + 部件面板，右 Chatter
- `PartPanel`：部件树与卡片，含层级、材质、供应商、总成、替代件、驱动动画
- 角色未绑定显示提示与角色库入口 `/settings/assistant-roles`
- 工具箱 `TOOLS` 增加"3D 场景"入口；画布 `next/dynamic` ssr:false

> **问题**：`pnpm nx lint webui` 有 4 处既有格式/导入排序错误（`studio/assets/history/page.tsx`、`aigc/asset/AssetLibrary.tsx`、`entity-engine/lib/build-zod-schema.ts`、`use-video-generation-controller.ts`），均不在本任务改动内，未处理。


## 门禁修复（既有问题）

✅ 12-05 — 协调者

- webui 4 处格式与导入排序：Biome 仅修该 4 文件
- service 2 处格式：`nx fix service`，仅格式
- 片段初始化测试期望过期：改为以全量为基准断言
- `pnpm check:affected` 全绿

## #13001 社区表结构与知识库配置（后端部分）

✅ 12-05 — developer-service（按用户要求未编译、未运行测试/lint）

- v20：`ai_knowledge_base` 加 `community_enabled`/`community_search_mode`/`community_stale_at` 与待重算部分索引；末尾建七张社区表
- 社区表按 v20 现状：entity_id 为 UUID 复合外键实体；chunk_id 引 chunk `stable_id`；`lease_owner` 为 BIGINT 存 fencingToken
- `KnowledgeBaseUpdateDTO`/`KnowledgeBaseVO` 加两字段，CRUD catalog 按类型推断开放读写
- 默认访问改社区字段须为所有者；治理 Header 走 `updateGovernance`，只许改社区字段（照 RoleCategory 写法）
- v108：`access.update=true`，新增两字段可编辑，其余只读；控制器单测构造同步

> **偏差**：设计写于 AAF-122 前，按 v20 现状适配——摘要输入与成员只取 `classification='CLASSIFIED'` 事实（未归类不投影 Neo4j）；`membership.summary_id` 可空（摘要生成前）；另加 parent 外键、chunk/document 外键与级联、两个查询索引。开启社区时写 `community_stale_at` 留给 #13004。

> **前端待办（developer-webui）**：`PUT /api/knowledge-bases/{id}` 请求体增可选 `communityEnabled: boolean`、`communitySearchMode: "NONE"|"LOCAL"|"DRIFT"`；`KnowledgeBaseVO` 增 `communityEnabled: boolean`、`communitySearchMode: string`（默认 false/NONE）。非所有者提交返回 FORBIDDEN，Studio 设置仅所有者可编辑；后台治理改走 EntityDef 表单（带 `X-AAF-Access-Mode`，只提交两字段）。

## #13001 社区表结构与知识库配置（前端部分）

✅ 12-05 — developer-webui（按用户要求未编译、未运行测试/lint）

- 类型：`KnowledgeBase` 加社区两字段；新增 `UpdateKnowledgeBaseInput`
- 更新接口与 `useUpdateKnowledgeBase` 改用 `UpdateKnowledgeBaseInput`
- `KnowledgeSettings` 加"启用社区分层"开关与"社区检索模式"下拉
- 决策：社区字段仅变更时提交，非所有者不改则保存不受影响
- 遗留：VO 无 ownerId，前端不能按所有者禁用，非所有者改动由后端拒绝

## #13002 社区计算与发布

✅ 12-05 — developer-service（按用户要求未编译、未运行测试/lint）

- 新增 `kn/community`：`KnowledgeCommunityBuilder`、`KnowledgeCommunityStore`、`CommunityContracts`、`KnowledgeCommunityProperties`（min-entities 50）
- GDS Cypher 聚合投影无向加权图 → `gds.leiden.stream`（3 层、固定种子、单线程）→ `finally` 释放
- 社区树严格嵌套：上层按成员多数归组、成员取子社区并集；单成员底层与单子上层不建
- 代际写入用 unnest 单语句并带 `lease_owner` 条件；发布事务内切换、CAS 清标记、清理保留 2 代
- 失败置 FAILED 保留标记；退避按 FAILED 代际数 10min×2^(n-1)≤6h；GDS 不可用只 WARN 一次

> **偏差**：认领（放弃遗留 BUILDING + 插入代际）放 Builder，前置检查移到认领前，避免跳过时留下空代际；#13004 调度只取租约、续租后调用 `build(kbId, lease)`。新增 Outcome `SKIPPED_BACKOFF`，退避状态存于 FAILED 代际行（跨节点、重启可见）。事实与证据口径同 Neo4j 投影（CLASSIFIED + ENTITY 对象）。membership.summary_id 暂为空，摘要阶段由 #13003 插在发布前（Builder 内已留位置）；`summarized`/`reused` 暂恒为 0。

## #13003 社区摘要版本、计费与向量

✅ 12-05 — developer-service（按用户要求未编译、未运行测试/lint）

- 新增 `KnowledgeCommunitySummarizer`、`CommunitySummaryPrompt`；Builder 发布前调用并回填 `membership.summary_id`
- 复用：社区身份(member_hash)+input_digest+prompt_digest 全同；prompt_digest 含模板、契约、模型
- 底层按度数取实体与事实，上层用子摘要，按 `summary-token-budget`(3000) 截断；新生成超 `max-summaries-per-run`(200) 调用前即 FAILED
- 计费照知识库涵盖主题：拥有者付费，precheck 后同事务写摘要版本+幂等结算；向量走 `EmbeddingService.embed` 记 model_id
- v12 加 `aaf.knowledge.community-summary.system/user` 提示词种子；`fill` 改 public 供复用

> **偏差**：幂等键尾部加 `:{generationId}`——摘要版本被清理后同输入再现时，新调用用量与旧结算记录摘要不同会被拒；同事务提交保证不重复计费。模型返回缺标题/摘要时不结算、本轮 FAILED。token 预算按字符数估算。社区提示词未加入 `CorePromptCacheWarmup`（社区为可选能力，缺失时本轮 FAILED）。BuildTarget 增 tenantId。

## #13004 待重算标记、调度、租约与失效

✅ 12-05 — developer-service（按用户要求未编译、未运行测试/lint）

- 标记：增量投影按库汇总后、全量重建成功后、开启社区时写 `community_stale_at`
- 失效内联 SQL 在 `TrustedKnowledgeStore`：撤销、分块停用、重新发布，命中社区及上层置 STALE
- 已写 AAF-122 j2 挂点：`OntologyBackfillService.converge` 步骤 c 后，败者与幸存者所属社区置 STALE
- `KnowledgeCommunityScheduler`：防抖 10min + 无待处理文档/outbox + NEO4J 追平；租约 5min、每 1/3 续租
- 决策：TOO_SMALL/NO_PAYER 按读取值清标记，免每轮空转

> **偏差**：j2 SQL 放 `TrustedKnowledgeStore.markMergedEntityCommunitiesStale`（MANDATORY 事务），回填服务无 JdbcTemplate；败者外加幸存者（其事实已变）。STALE 沿 `parent_community_id` 递归到上层。分块重新启用只写标记不置 STALE。开启社区时实体未写回，用不按 `community_enabled` 过滤的 `requestCommunityRebuild`。认领与遗留 BUILDING 清理沿用 #13002 放在 Builder；回填的图变更经 outbox 由 `projectPending` 写标记。

## #13005 管理后台手动重算

✅ 12-05 — developer-service（按用户要求未编译、未运行测试/lint，未补单测）

- `KnowledgeBaseService.requestCommunityRebuild`：UPDATE+ADMIN_MAINTENANCE 校验，未开启社区拒绝
- 写 `markCommunityStale`，由调度防抖、投影追平后计算
- 端点 `POST /api/knowledge-bases/actions/rebuild-community`，body `{id}`，带操作审计
- v108 `knowledge-base` 加行级动作"重算社区"（仅已开启时可见），列表加 communityEnabled 列

> **偏差**：端点未用 tasks 的 `/api/knowledge/bases/{id}/community/rebuild`——控制器基址为 `/api/knowledge-bases`，且 `EntityActions` 不替换 `{id}`、单记录动作以 body 传 id，照 #12215 `/actions/*` 写法；请求体复用 `KnowledgeOntologyActionDTO`。

## #13006 检索接入 LOCAL 与 DRIFT（后端部分）

✅ 12-05 — developer-service（按用户要求未编译、未运行测试/lint，未补单测）

- 新增 `KnowledgeCommunityRetriever`：已发布代际判定、DRIFT 向量匹配（每库 Top-3，限当前 model_id）、成员分块递归判定、LOCAL 底层社区；只读 ACTIVE
- `HybridSearchService`：按库定状态，来源过滤全跳过；DRIFT 召回前匹配、精排后 `1/(60+rank)×1.1` 重排；LOCAL 按最终命中附加；社区与状态按 finalScope 复核
- 契约逐层加 `communities`/`communityStatuses`（Response、REST VO、`KnowledgeSearchApi.SearchResult`）；`AuthorizedKnowledgeBase` 加社区两字段，适配器读库
- 工具输出加 `communities`（摘要单条 800、总 2000 字，不占片段预算）；语音输出附"主题背景"；`drift-top-k`/`drift-boost` 入 `aaf.knowledge.community`
- 同步测试构造：`HybridSearchServiceTest`、`DefaultUnifiedRetrievalPortTest`、`KnowledgeBaseSearchServiceTest`

> **偏差**：社区查询异常（含 DRIFT 查询向量失败、无检索用户）时该库状态记 NOT_READY 并 WARN，检索照常返回，未新增状态值；成员判定失败保持精排顺序。来源过滤按归一化后的 `SourceFilters` 判空（工具链路固定传空 `documentIds`，不应视为过滤）。社区计 score：DRIFT 为摘要相似度，LOCAL 为所含命中最高融合分。工具只有社区无片段时不再返回 NO_MATCH。

> **前端待办（developer-webui）**：`POST /api/knowledge-bases/search` 响应（`SearchResponse`，`lib/types/knowledge.ts`）增可选 `communities?: { knowledgeBaseId: string; communityId: number; level: number; title: string; summary: string; keyEntities: string[]; score: number }[]` 与 `communityStatuses?: Record<string, "NOT_APPLICABLE" | "DISABLED" | "NOT_READY" | "SKIPPED_SOURCE_FILTER" | "APPLIED">`（key 为知识库 stable_id）。仅类型，无界面改动要求。

## #13006 检索接入 LOCAL 与 DRIFT（前端部分）

✅ 12-05 — developer-webui（按用户要求未编译、未 typecheck/lint，未补单测）

- `lib/types/knowledge.ts` 新增 `KnowledgeSearchCommunity`、`KnowledgeCommunityStatus`
- `SearchResponse` 加可选 `communities`、`communityStatuses`（key 为知识库 stable_id）
- 仅类型，无界面改动

## #13012 3D 场景页对话并入全局助理

✅ 12-05 — developer-webui（按用户要求未编译、未 typecheck/lint，未补单测）

- 新增 `useChatterPageSession`：挂载登记技能/线程 key/toolkit，卸载清除
- `chatter-store` 加 `pageSession`（内存态，partialize 已排除）
- `GlobalChatter` 读登记：技能锁定 target、独立线程 key、注入 toolkit，工具栏固定标题禁切换；projectContext 优先
- 3D 场景页删右侧 `<Chatter>`，改 `useChatterLayoutPreference("panel")` + 登记，画布占满
- 修正 `scene-control-toolkit` 注释用法示例

## 执行事件精简 S2/S3/S5（未分配任务号）

✅ 12-06 — developer-service（按用户要求未编译、未运行测试/lint）

- S2：Mapper 对 TOOL_RESULT_TEXT_DELTA 只缓冲失败预览，不产事件
- S3：ARGS_DELTA/COMPLETED 仅 content.draft.upsert 产出
- S5：TOOL_RESULT_START 不产事件；轨迹工具耗时取 STARTED→终态
- 删 mapToolResultStart/mapToolResultTextDelta 与轨迹 executionStartedAt
- 同步 AgentScopeEventMapperTest、ExecutionTraceRecorderTest 断言

> **注意**：枚举与 AafAiTaskEventRegistry 公开名未删；前端 use-copywriting.ts 隐藏列表中 af.tool.result_started/result_progress 已无来源，未改。依据 [execution-events-review.md](execution-events-review.md)。

## #13016 文档同步

✅ 12-09 — architect

- nexus-knowledge-tech：社区改已立项，LOCAL/DRIFT 已实现，GLOBAL 后续
- asset-3d-knowledge-tech：补落地范围、模式、GDS 决策与组合
- runtime-event：增 clientCommand 通道与工具事件精简
- design 增"实现偏差"；review 标 S1 已做、S4/S6/S7 未做
- 只改文档，未编译、未测试

## #13013 演示联调

✅ 12-10 — 协调者

- 人工冒烟通过：上传 GLB、导入配置、对话控制
- DESCRIBE 结果无 clientCommand，卡片改按只读显示
- 删排查用 console.warn

## #13014 社区联调

⏳ 12-10 — 协调者

- 本地 Neo4j 装 GDS 2.22，compose 增 NEO4J_PLUGINS
- 算出 2 层 15 社区，摘要与向量齐全
- LOCAL 检索每次附 4～7 社区摘要（DEBUG 日志确认）
- v21 3D 库默认开社区，模式 DRIFT；topK 默认 3→5
- 评测集未做，待数据量上来后补

> S4 已修：仅实时判定收敛到 LiveOnlyExecutionEvents，由事件存储统一跳过；原判定挂在只处理 ASSISTANT 事件的分支，AGENT 产生的 contentDelta 一直落库。