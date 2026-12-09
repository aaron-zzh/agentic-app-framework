---
level: Practice
layer: Model
purpose: AAF-130 知识图谱社区分层与 3D 场景对话控制演示的技术设计
status: draft
version: 1.3.2
date: 2026-12-09
author: AaronZZH & Kiro
tags:
  - AAF-130
  - 社区检索
  - Neo4j GDS
  - Three.js
related:
  - requirement.md
  - tasks.md
  - ../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md
  - ../../../design/framework/engine/data-knowledge/asset-3d-knowledge-tech.md
changelog:
  - 2026-12-09 v1.3.2 | #13016：新增"实现偏差"一节，记录以代码为准的偏差及被 AAF-133 替换的 3D 演示内容；决策正文不改
  - 2026-12-05 v1.3.1 | 按 architect 四审修订：角色按 code 插入并照企业运营助理挂载块同时挂到模板与默认副本（含 admin）；初始化器新增文档组；切换角色路径不可调用 scene_control；工具声明 inputSchema；技能 md 前置字段；解绑错误映射；fencing 用 fencingToken
  - 2026-12-05 v1.3.0 | 按 architect 三审修订：改为默认助理 + 内置角色 + 内置通用技能（技能锁定角色，删除专用助理）；种子未部署直接修改；文档入库改为管理员导入一次；租约改用 DistributedLeasePort；摘要拆为版本表；加权默认 0.1；上层输入摘要由子社区计算
  - 2026-12-05 v1.2.0 | 按 architect 复审修订
  - 2026-12-05 v1.1.0 | 按 architect 首轮审查修订
  - 2026-12-05 v1.0.0 | 初版
---

# 设计：知识图谱社区分层与 3D 场景对话控制演示（AAF-130）

> 🔴 高风险：本设计经人类审核后才能开发。

## 参考文档

- 需求：[requirement.md](requirement.md)
- 架构设计：[NexusKB 技术设计 · 社区检索](../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md#社区检索community)
- 方案：[3D 资产知识库技术方案](../../../design/framework/engine/data-knowledge/asset-3d-knowledge-tech.md)
- 技能与工具解析：[skill-tool-resolution.md](../../../design/framework/intelligent/skill/skill-tool-resolution.md)

## 路径缩写

- `kn` = `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework/engine/knowledge`
- `km` = `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/knowledge`
- `s3d` = `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/ai/scene3d`
- `seed` = `apps/service/aaf-api/src/main/resources/db/seed`
- `web` = `apps/webui/src`

## 部署前提

所有 schema 与 seed 尚未部署，本故事**直接修改** `v20__knowledge_schema.sql`、`v12__init_seed_data.sql`、`v21__knowledge_seed.sql` 与 `v108__knowledge_entity_def.sql`，不新增迁移或补丁 seed，不做存量数据回填。本地已执行过旧脚本的数据库需重建。

## 社区分层

### 启用范围与检索模式

社区按知识库开启，不是全部知识库都计算：

- `community_enabled`（默认 `false`）：是否计算社区。只有知识库所有者和持有 `ADMIN_MAINTENANCE` 的管理员可改。
- `community_search_mode`（`NONE` / `LOCAL` / `DRIFT`，默认 `NONE`）：检索时如何使用社区。**由服务端按知识库配置决定，模型和客户端都不能传入**。
- 实体数少于 `aaf.knowledge.community.min-entities`（默认 50）时跳过计算。

GLOBAL（社区摘要 Map-Reduce 汇总）属于生成而不是检索，移出本故事。

### 计算引擎

只用 Neo4j GDS 社区版。没有 Neo4j 或未装 GDS 时计算失败并记录，检索是否使用社区只看 PostgreSQL 中是否有已发布的社区代际，不实时探测 GDS。不为无 Neo4j 环境另写计算路径。

### 数据模型

**`ai_knowledge_base` 新增列**

| 列 | 类型 | 说明 |
|----|------|------|
| `community_enabled` | BOOLEAN NOT NULL DEFAULT FALSE | 是否计算社区 |
| `community_search_mode` | VARCHAR(16) NOT NULL DEFAULT 'NONE' | CHECK 取 NONE/LOCAL/DRIFT |
| `community_stale_at` | TIMESTAMP(6) | 非空表示待重算，值为最近一次变更时间；部分索引 `WHERE deleted = FALSE AND community_stale_at IS NOT NULL` |

**社区表**

| 表 | 字段 | 约束与索引 |
|----|------|-----------|
| `ai_knowledge_community` 社区身份 | id、knowledge_base_id、level、member_hash、member_count、status（ACTIVE/STALE）、stale_reason、created_at、updated_at | UNIQUE(knowledge_base_id, level, member_hash)；UNIQUE(id, knowledge_base_id)；FK knowledge_base_id |
| `ai_knowledge_community_summary` 摘要版本 | id、community_id、knowledge_base_id、summary_input_digest、prompt_digest、title、summary、key_entities JSONB、rating、model_id、created_at | UNIQUE(community_id, summary_input_digest, prompt_digest)；UNIQUE(id, knowledge_base_id)；复合外键 (community_id, knowledge_base_id) |
| `ai_knowledge_community_summary_embedding` 摘要向量 | summary_id、knowledge_base_id、model_id、embedding vector(1536) | PK(summary_id, model_id)；复合外键 (summary_id, knowledge_base_id)；索引 (knowledge_base_id, model_id)；按知识库精确排序，不建 HNSW |
| `ai_knowledge_community_generation` 社区代际 | id、knowledge_base_id、status（BUILDING/PUBLISHED/SUPERSEDED/FAILED）、lease_owner、level_count、community_count、error、started_at、published_at | 部分唯一索引：每库最多一个 PUBLISHED、最多一个 BUILDING；UNIQUE(id, knowledge_base_id) |
| `ai_knowledge_community_membership` 代际内社区 | generation_id、knowledge_base_id、community_id、summary_id、parent_community_id | PK(generation_id, community_id)；复合外键 (generation_id, knowledge_base_id)、(community_id, knowledge_base_id)、(summary_id, knowledge_base_id) |
| `ai_knowledge_entity_community` 实体归属 | generation_id、knowledge_base_id、entity_id、level、community_id | PK(generation_id, entity_id, level)；复合外键 (generation_id, knowledge_base_id)、(community_id, knowledge_base_id)、(entity_id, knowledge_base_id)；索引 (generation_id, community_id) |
| `ai_knowledge_community_chunk` 社区分块映射 | generation_id、knowledge_base_id、community_id、chunk_id、document_id | PK(generation_id, community_id, chunk_id)；复合外键 (generation_id, knowledge_base_id)、(community_id, knowledge_base_id)；索引 (generation_id, chunk_id)、(document_id) |

要点：

- **摘要与身份分离**：每个代际通过 `membership.summary_id` 引用自己的摘要版本。构建中的代际写入新摘要版本，不改动已发布代际引用的版本，构建失败不会污染线上结果。
- **社区分块映射**只覆盖底层社区；上层社区的分块按 `parent_community_id` 向下汇总。
- **summary_input_digest**：底层社区取"任一端为成员实体的当前有效事实"的 fact_key 与 evidence id，排序后 sha256；上层社区取子社区 digest 排序后 sha256，与生成输入一致，也避免重复扫描事实。
- **清理策略**：新代际发布时旧代际置 SUPERSEDED，保留最近 2 个代际的映射数据；不再被保留代际引用的摘要版本、向量与社区身份一并删除。

**失效规则**

| 来源 | 挂点 | 处理 |
|------|------|------|
| 文档撤销 | `TrustedKnowledgeStore.revokeDocument` | 已发布代际 `community_chunk` 中该文档涉及的社区置 STALE，写 `community_stale_at` |
| 分块停用 | `TrustedKnowledgeStore.setChunkEnabled` | 该分块涉及的社区置 STALE，写标记 |
| 文档重新发布 | 发布事务中旧代际事实失效处 | 旧事实涉及的社区置 STALE，写标记 |
| 实体合并 | AAF-122 #12212 `OntologyBackfillService` 回填事务（v20 写 `merged_into_id`，实体行保留） | 被合并实体所属社区置 STALE，写标记 |

以上都在原事务内用内联 SQL 执行，与 `markSummaryStale` 写法一致，`TrustedKnowledgeStore` 不依赖 `kn/community` 包。检索排除 STALE 社区；STALE 社区的输入摘要已变化，重算时生成新摘要版本。

### 类结构

| 类 | 包 | 职责 |
|----|----|------|
| `KnowledgeCommunityBuilder` | `kn/community` | GDS 投影、Leiden、成员匹配、映射写入、发布 |
| `KnowledgeCommunitySummarizer` | `kn/community` | 自底向上生成摘要版本、逐个结算落库、摘要向量 |
| `KnowledgeCommunityScheduler` | `kn/community` | 扫描待重算知识库、取得租约、续租、调用 Builder |
| `KnowledgeCommunityStore` | `kn/community` | 社区表的 JdbcTemplate 读写 |
| `KnowledgeCommunityRetriever` | `kn/community` | LOCAL 与 DRIFT 的社区查询，只接受已授权知识库；负责知识库 stable_id 与内部 id 的转换 |
| `CommunityContracts` | `kn/community` | `CommunitySearchMode`、`CommunityStatus`、`CommunityContext`、`CommunityRunResult` |
| `HybridSearchService`（改） | `kn/rag` | 按知识库模式接入 LOCAL、DRIFT |
| `KnowledgeAccessScopeAdapter`（改） | `km/service` | 解析授权知识库时带出社区配置 |
| `TrustedKnowledgeStore`（改） | `kn/trusted` | 失效挂点内联 SQL |
| `KnowledgeGraphProjectionService`（改） | `kn/trusted` | `projectPending` 按知识库汇总后、`rebuild` 中 `store.completeGraphRebuild` 返回成功后写 `community_stale_at` |

### 接口定义

```java
public enum CommunitySearchMode { NONE, LOCAL, DRIFT }

/** 单个知识库在本次检索中社区能力的实际状态。 */
public enum CommunityStatus {
    NOT_APPLICABLE,        // 模式为 NONE
    DISABLED,              // 配置了模式但 community_enabled=false
    NOT_READY,             // 没有已发布代际
    SKIPPED_SOURCE_FILTER, // 请求带来源过滤，不使用社区
    APPLIED
}

/** 返回给调用方的社区上下文；knowledgeBaseId 为 stable_id，必须属于 finalScope。 */
public record CommunityContext(
        UUID knowledgeBaseId, Long communityId, int level,
        String title, String summary, List<String> keyEntities, double score) {}

public record CommunityRunResult(
        Long knowledgeBaseId, Long generationId, Outcome outcome,
        int levelCount, int communityCount, int summarized, int reused, String error) {
    public enum Outcome {
        PUBLISHED, SKIPPED_DISABLED, SKIPPED_TOO_SMALL, SKIPPED_NO_PAYER,
        SKIPPED_PROJECTION_NOT_READY, SKIPPED_LEASE_HELD, FAILED
    }
}
```

**签名变更**（协调者同步所有使用方；均为只增字段）

| 类型 | 变更 | 使用方 |
|------|------|--------|
| `KnowledgeSearchContracts.AuthorizedKnowledgeBase` | 增加 `communityEnabled`、`communitySearchMode` | `KnowledgeAccessScopeAdapter`；测试 `HybridSearchServiceTest` |
| `KnowledgeSearchContracts.Response` | 增加 `List<CommunityContext> communities`、`Map<UUID, CommunityStatus> communityStatuses` | 构造方 `HybridSearchService`；读取方 `KnowledgeBaseService.search`、`RagEvaluationService`、`RagGenerationService`、`DefaultUnifiedRetrievalPort`；测试 `DefaultUnifiedRetrievalPortTest`、`KnowledgeBaseSearchServiceTest`、`HybridSearchServiceTest` |
| `KnowledgeSearchResponseVO`（REST 响应） | 增加 `communities`、`communityStatuses` | `KnowledgeBaseService.toSearchResponse`、`DefaultKnowledgeSearchApi`；前端检索响应类型增加可选字段（`Record<string, …>`） |
| `KnowledgeSearchApi.SearchResult` | 增加 `communities`、`communityStatuses` | `DefaultKnowledgeSearchApi`、`RealtimeKnowledgeSearchService`、`RehabGuideService`、`DefaultAssistantConversationContextApi` |
| `RealtimeKnowledgeSearchService.SearchResponse` | 增加 `communities` | `KnowledgeSearchToolHandler`（自行构造）、实时语音工具输出 |
| `ChatterProps` / `ChatterRuntime` / `AgUiChatProvider` | 增加可选 `threadStorageKey`、`toolkit` | 3D 场景页面；不传时行为不变 |

结果链路保持 `KnowledgeSearchToolHandler → RealtimeKnowledgeSearchService → DefaultKnowledgeSearchApi → KnowledgeBaseService.search → HybridSearchService`，不新增绕过 `KnowledgeBaseService` 的路径。`AuthorizedQuery`、`SearchQuery` 与 `knowledge_search` 工具参数不变。

### 计算流程

1. **标记**：以下事件写 `community_stale_at = now()`（仅 `community_enabled=true`）：增量投影完成、全量图重建成功、失效挂点、手动重算。
2. **筛选**：`KnowledgeCommunityScheduler` 查询满足以下条件的知识库：
   - `community_stale_at <= now() - debounce`（默认 10 分钟）；
   - 库内没有待处理或处理中文档；
   - 没有待处理的图投影 outbox，没有进行中的图重建，`TrustedKnowledgeStore.isProjectionReady(kb, "NEO4J")` 为真。
3. **租约**：在 framework 内直接使用 `engine.lease.DistributedLeasePort`，key 为 `knowledge-community:{kbId}`。取得租约后定时续租，每次写入与发布前调用 `requireCurrent` 守卫；未取得租约返回 `SKIPPED_LEASE_HELD`。写法参照 `KnowledgeDocumentExecutionLeaseService`，但不依赖、不抽取、不移动该类。
4. **认领**：插入 BUILDING 代际，`lease_owner` 写入租约的 `fencingToken`；部分唯一索引保证每库只有一个 BUILDING。上次租约丢失遗留的 BUILDING 代际在本次认领前置 FAILED。所有写入与发布带 `WHERE lease_owner = ?` 条件，作为 fencing。
5. **前置检查**：未开启、实体不足、所有者为空时结束，返回对应 Outcome。
6. **投影内存图**：Cypher aggregation 形式的 `gds.graph.project`，图名 `aaf-community-{kbId}-{generationId}`，关系按无向处理，同一实体对的多条事实合并为权重。具体语法以部署的 GDS 版本文档为准。
7. **聚类**：`gds.leiden.stream`，`includeIntermediateCommunities=true`、`maxLevels=3`、`randomSeed` 固定、`concurrency=1`。层数取决于收敛结果，可能只有 1 层。
8. **释放**：`finally` 中 `gds.graph.drop`。
9. **匹配**：每个社区按 `(knowledge_base_id, level, member_hash)` 查身份表，存在则复用身份，否则新建；计算 `summary_input_digest`。
10. **映射**：底层社区成员实体的当前有效事实 → evidence → `focus_chunk_id` 与 document_id，写入 `ai_knowledge_community_chunk`。
11. **摘要**：见下节。
12. **发布**：一个事务内新代际置 PUBLISHED、旧代际置 SUPERSEDED、本代际包含的社区恢复 ACTIVE，按读取值条件清空 `community_stale_at`，执行清理策略。
13. **失败**：代际置 FAILED 并记录 error，保留 `community_stale_at`，下一轮重试；连续失败按指数退避，GDS 不可用只记一次 WARN。

社区 ID 不投影到 Neo4j；DRIFT 直接用 PostgreSQL 中的映射。

已知成本：任一成员或其事实变化会改变该社区及所有上层社区的输入摘要，上层摘要随之重新生成。

### 社区摘要与计费

- **生成**：自底向上。底层按度数取核心实体与主要事实，受 `summary-token-budget` 限制；上层用子社区摘要。结构化输出为标题、摘要、核心实体、评分。模型调用用 `DashScopeStructuredOutputClient`，prompt 快照与指纹沿用 `KnowledgeDocumentSummaryService` 的做法。
- **复用**：`(community_id, summary_input_digest, prompt_digest)` 已有摘要版本时直接引用，不调用模型、不计费。
- **计费与落库**：沿用 `KnowledgeBaseSummaryService` 的知识库级模式。付费人为知识库 `owner_id`，为空则跳过。每个社区调用前 `creditGuard.precheck`；调用后**在同一事务内** `settleIdempotently` 并写入摘要版本，重试时直接复用。幂等键 `knowledge:community-summary:{kbId}:{communityId}:{summaryInputDigest}:{promptDigest}`。
- **上限**：每轮最多生成 `max-summaries-per-run`（默认 200）个摘要，超出时本轮代际 FAILED 并记录原因。
- **向量**：摘要版本按全局向量模型生成并记录 `model_id`；检索时按 `model_id` 分组生成查询向量。当前向量模型全局唯一，分组只为模型切换留出正确性保证。

### 检索接入

`HybridSearchService.search` 在授权后按每个知识库的配置处理，`communityStatuses` 按知识库分别返回：

- **来源过滤**：请求带非空 `sourceFilters` 时该次检索所有知识库都不使用社区，状态为 `SKIPPED_SOURCE_FILTER`。
- **NONE**：现有链路不变。
- **LOCAL**：精排后，命中分块经 `ai_knowledge_community_chunk(generation_id, chunk_id)` 查到已发布代际中 ACTIVE 的底层社区，取其摘要版本附加到 `communities`。
- **DRIFT**：
  1. 按 `model_id` 生成查询向量，匹配已发布代际中 ACTIVE 社区的摘要向量，每库取 Top-K（默认 3）。
  2. 三路召回、RRF 融合与 Rerank 照常执行。
  3. **精排之后**重新排序：`final = 1 / (RRF_K + rank) × (1 + drift-boost)`，`rank` 为精排名次（未配置重排或重排失败时为融合名次）；只有属于匹配社区的分块（经 `community_chunk` 一次 `ANY` 查询判定）乘以加权。`drift-boost` 默认 0.1，由 #13014 评测调整。只加权不过滤，LITERAL 内容不会被排除。
  4. `Hit.score` 仍返回融合分数，只调整顺序，与现有重排行为一致。
  5. 匹配到的社区附加到 `communities`。
- **复核**：返回前所有 `CommunityContext` 按 `finalScope` 复核知识库授权。
- 三路通道的方法签名不变。

## 3D 场景演示

### 组合方式

使用用户自己的**默认助理**，新增一个**内置角色**和一个**内置通用技能**，知识库绑定在角色上：

- **技能** `system.skill.scene-3d-control`（3D 场景控制）：放 `apps/service/aaf-framework/src/main/resources/aaf/skills/`，由 `SkillMarkdownSourceSynchronizer` 在空库时导入。前置字段为 `toolAccessMode: RESTRICT`、`visibility: INTERNAL`、`tool: scene_control | 100`，不写 `systemBinding`。提示词说明场景清单用法与指令格式。
- **角色** `system.role.scene-3d`（3D 场景）：在 `v12__init_seed_data.sql` 中按 code 插入（生成 ID，位于角色 `setval` 之后，与企业运营助理写法一致），visibility `SYSTEM`；`skill_ids` 以 `ON_DEMAND` 绑定上述技能；`tool_whitelist` 为 `["scene_control"]`；`knowledge_base_ids` 绑定 3D 场景知识库。满足 AAF-129 校验。
- **角色挂载**：照"企业运营助理角色挂载"块的写法新增一个挂载块，位于 admin 副本创建与模板绑定复制之后，同时挂到模板 `system.assistant.default-user` 和所有 `source_system_key='system.assistant.default-user'` 且 `is_default=TRUE` 的默认副本（含 admin），非默认绑定。新用户创建默认助理时由 `provisionDefaultForUser` 复制模板绑定。模板现有 5 个角色（含企业运营助理），加上后为 6 个，低于最低套餐 `assistant_role_count`（12）。
- **知识库**"3D 场景资产"：在 `v21__knowledge_seed.sql` 中新增，固定 stable_id，visibility `SYSTEM_PUBLIC`，`owner_id` 为平台管理员（社区摘要付费人），`community_enabled=true`、`community_search_mode='DRIFT'`。

**角色切换**

- **3D 场景页面**：只传 `agentSkill="system.skill.scene-3d-control"`。后端 `roleByExplicitSkill` 在用户默认助理中找到唯一持有该技能的角色，锁定为 `ROUTE_FIXED`（3D 场景角色 + 该技能）。不传助理 ID，不涉及助理执行权限。
- **普通对话**：`/studio/chat` 中协调者可按需用 `activate_role` 切到 3D 场景角色。此时没有选中技能，RESTRICT 下只保留基础工具，`scene_control` 不可调用，只能检索 3D 场景知识库做问答。
- **角色被解绑**：用户在角色库解绑后，后端在 SSE 开始前以 HTTP 错误返回 `EXECUTION_ROUTE_SKILL_NOT_AVAILABLE`。`ag-ui-runtime.tsx` 的 `classifyError` 增加该错误码映射，页面据此提示并给出角色库入口。

**隔离效果**：`scene_control` 只在 3D 场景角色的白名单里，3D 场景知识库只绑定在这个角色上。默认角色的普通对话既看不到该工具，也不检索该知识库。

### 场景清单与模型

- 模型：three.js 官方 `RobotExpressive.glb`（CC0），放 `apps/webui/public/models/scene3d/robot/`，记录来源。
- 场景清单唯一来源：`apps/service/aaf-api/src/main/resources/scene3d/robot/manifest.json`。内容为部件层级（与模型节点名一致）、材质、动画驱动的骨骼、虚构的供应商、替代件、装配与版本关系。**材质、动画、供应商都作为实体建模**，不用 LITERAL 值。
- `GET /api/scene3d/scenes/{sceneId}/manifest`（需登录）返回清单，前端用 TanStack Query 缓存。
- 清单对应的 Markdown 文档在开发时生成并提交到 bootstrap 资源目录；`BootstrapKnowledgeDocumentInitializer` 的 `GROUPS` 新增一组（3D 场景知识库 stable_id、documentType、资源清单），启动时写入文档库。**演示前由管理员在 3D 场景知识库页面执行一次"从文档库导入"**，该步骤写入联调与验收前置条件；不另写自动导入。

### 后端工具

```java
/** 3D 场景控制：严格校验指令并返回校验后的指令 JSON，由前端执行。纯展示，无业务副作用。 */
@Component
public final class SceneControlTool implements ContextAwareToolHandler {
    public static final String TOOL_NAME = "scene_control";
    // sceneId：已登记的场景
    // action: PLAY_ANIMATION | SET_EXPRESSION | HIGHLIGHT | FOCUS | SET_VISIBLE | SET_MATERIAL | RESET
    // targets：部件名列表，必须在该场景清单内；animation、expression、material 同样按清单校验

    @Override
    public boolean readOnly() {
        return true; // 只读，轻量态可直接调用，不触发升级为任务
    }

    // 覆盖 description() 与 inputSchema()：sceneId（字符串）、action（上述枚举）、targets（字符串数组）、
    // animation、expression、material（可选字符串），required 为 sceneId 与 action；默认空 schema 会让模型拿不到调用契约
}
```

位于 `s3d`，与 `KnowledgeSearchToolHandler` 一样用 `@Component` 注册。启动时加载全部场景清单作为白名单。内置 handler 无需登记 `ai_tool_catalog`。

### 前端

| 模块 | 位置 | 职责 |
|------|------|------|
| 页面 | `web/app/studio/create/tools/scene3d/page.tsx` | 左画布、右 `<Chatter preset="ai" layout="page" agentSkill="system.skill.scene-3d-control" threadStorageKey="aaf:scene3d-thread-id" toolkit={sceneControlToolkit} hideToolbar />` |
| 场景 | `web/features/scene3d/SceneCanvas.tsx` | R3F 加载模型、动画混合、表情 morph、高亮、相机聚焦、显示隐藏、换材质 |
| 部件面板 | `web/features/scene3d/PartPanel.tsx` | 部件树与部件卡片，数据来自清单接口 |
| 场景 store | `web/features/scene3d/scene-store.ts` | Zustand：当前动画、表情、高亮、相机目标、已执行 toolCallId |
| 指令渲染 | `web/features/scene3d/scene-control-toolkit.tsx` | `scene_control: { type: "backend", render }` |
| 入口 | `web/app/studio/create/tools/page.tsx` | `TOOLS` 增加卡片 |
| Chatter（改） | `web/features/chatter`（`ChatterProps`、`ChatterRuntime`、`runtime/chatter-runtime-state.ts`）、`web/features/livechat/runtime/ag-ui-runtime.tsx` | 可选 `threadStorageKey`、`toolkit` 逐层透传；`toolkit` 与默认 toolkit 合并；`threadStorageKey` 替代默认 `aaf:chatter-thread-id`；不传时行为不变 |

指令执行规则：

- render 只渲染指令卡片组件；组件在 `useEffect` 中、工具结果到达且 zod 复核通过后派发到 store，不在渲染阶段改状态。
- store 记录已执行 toolCallId，同一调用只执行一次。
- 刷新页面后画布回到初始状态，不重放历史指令（线程恢复只还原文本消息）。
- 页面隐藏工具栏，避免切换到其他角色或会话；使用独立线程 key，与 `/studio/chat` 的会话互不共享。
- 其他页面不注入该 toolkit；`/studio/chat` 切到 3D 场景角色时 `scene_control` 本身不可调用（见"角色切换"）。

## 设计决策（ADR）

| 决策 | 选择 | 原因 |
|------|------|------|
| 启用范围 | 按知识库开启，默认关闭 | 控制摘要成本；小知识库聚类无意义 |
| 检索模式来源 | 服务端按知识库配置 | 模型不可控；不改 `AuthorizedQuery` 与 `SearchQuery` |
| 计算引擎 | 仅 Neo4j GDS 社区版 | 图数据已在 Neo4j；不维护两套引擎 |
| 备选（未采用） | PostgreSQL + Java Leiden | 与 GDS 并存即并行抽象；如需无 Neo4j 部署，整体替换而非并存 |
| 社区表 | 身份、摘要版本、代际分离 | 跨代际复用 ID 与摘要；构建失败不污染已发布代际 |
| 摘要复用 | 社区 + 输入摘要 + prompt 摘要 | 只按成员会让撤销内容与过期事实残留 |
| 计费 | 知识库级，逐个结算落库，每轮设上限 | 社区摘要没有入库 run；重试不重复调用模型 |
| DRIFT | 精排之后按社区成员加权，默认 0.1 | 精排前加权会被重排抵消；权重过大会压过重排结果 |
| 证据反查 | 计算时预生成社区分块映射 | 检索时避免证据表全表扫描 |
| 来源与撤销 | 带来源过滤时不用社区；失效挂点置 STALE | 摘要跨文档，无法逐条按来源复核 |
| 并发 | `DistributedLeasePort` 租约 + BUILDING 唯一 + lease_owner fencing + 投影追平 | framework 不能依赖 aaf-api 的文档租约类；不在半张图上聚类 |
| GLOBAL | 移出本故事 | 属于生成，优先级最低 |
| 演示组合 | 默认助理 + 内置角色 + 内置通用技能，技能锁定角色 | 无需专用助理与执行权限改动；工具与知识库只在该角色生效 |
| 技能命名 | 通用"3D 场景控制"，工具带 sceneId | 新增场景只加清单 |
| 种子 | 直接修改未部署的 v12、v21 | 不做回填与补丁 seed |
| 文档入库 | 管理员导入一次 | `BootstrapKnowledgeDocumentInitializer` 只写文档库；自动导入需另评估计费 |
| 工具位置 | aaf-api `scene3d` 包，只读 | aaf-framework 禁止业务逻辑；只读才不触发任务升级 |
| 清单 | 后端唯一来源，前端经接口获取 | 避免前后端两份真理 |
| 会话隔离 | 独立线程 key + 隐藏工具栏 | 全局线程共享会把页面状态带到其他对话 |
| toolkit | 页面经 `Chatter` prop 注入 | 共享 runtime 不依赖演示功能 |
| 3D 模型 | RobotExpressive.glb | CC0，自带骨骼、表情和动画 |

## 实现偏差

> 以代码为准（12-09 核对）。上文决策正文保留为审核记录；逐任务的细节偏差见 [dev-log](dev-log.md)。

### 社区分层

| 设计 | 实际 | 说明 |
|------|------|------|
| 手动重算 `POST /api/knowledge/bases/{id}/community/rebuild` | `POST /api/knowledge-bases/actions/rebuild-community`，body `{id}` | 控制器基址为 `/api/knowledge-bases`，EntityDef 单记录动作以 body 传 id |
| 摘要与成员取全部当前事实 | 只取 `classification = 'CLASSIFIED'` 且客体为实体的事实 | 与 Neo4j 投影口径一致（AAF-122 后未归类事实不投影） |
| 摘要幂等键 `…:{summaryInputDigest}:{promptDigest}` | 尾部追加 `:{generationId}` | 摘要版本被清理后同输入再现时避免与旧结算记录冲突 |
| `CommunityRunResult.Outcome` 七项 | 另有 `SKIPPED_BACKOFF` | 退避状态存于 FAILED 代际行 |
| 实体合并失效由后合入方补写 | 已在 `TrustedKnowledgeStore.markMergedEntityCommunitiesStale` 落地 | 败者与幸存者所属社区均置 STALE |

跨模块合同已同步到 [NexusKB 技术设计 · 社区检索](../../../design/framework/engine/data-knowledge/nexus-knowledge-tech.md#社区检索community)。

### 3D 场景演示

以下内容已被 AAF-133 [3D 场景改为读取资产模型](../AAF-133/scene3d-from-asset-design.md) 替换，上文对应段落不再是现行合同：

| 上文内容 | 现行做法 |
|---------|---------|
| 场景清单 `scene3d/robot/manifest.json`、`SceneManifestRegistry`、`GET /api/scene3d/scenes/{sceneId}/manifest` | 已删除；清单由资产模块按 `asset_model.profile` 与 `scene_config` 组装，经 `GET /api/scene3d/assets`、`/{stableId}/manifest`、`/{stableId}/file` 提供（D28、D30） |
| `scene_control` 参数 `sceneId`、启动时加载清单白名单 | 改为 `assetId`（资产 stable_id），每次调用按当前工作区读取清单校验；新增只读动作 `DESCRIBE` |
| 模型放 `apps/webui/public/models/scene3d/robot/` | 已删除；演示前在资产管理上传，再导入演示配置（D27） |
| 页面右侧 `<Chatter … threadStorageKey toolkit hideToolbar />` | 页面不再内嵌 `<Chatter>`，改用全局单例 GlobalChatter 的 panel 布局：`useChatterLayoutPreference("panel")` + `useChatterPageSession`（技能、独立线程 key、toolkit、标题、`pageContext`） |

另有两处未在上文记录的实现：

- 场景 store 把"高亮"与"选中"分开：`scene_control` 的 HIGHLIGHT 写高亮，点选部件写选中；点部件或画布空白处清除高亮。
- 欢迎建议改为角色级配置 `ai_role.welcome_suggestions`，`GET /api/system/chat/suggestions?skill=` 按技能锁定的角色（无技能时取默认助理默认角色）返回；访客建议不变。见 [AAF-133 scene3d 设计 · 实现偏差](../AAF-133/scene3d-from-asset-design.md#实现偏差)。

工具结果经 `clientCommand` 下发前端的通道见 [执行事件与投影 · 工具客户端指令](../../../design/framework/intelligent/runtime-event.md#工具客户端指令clientcommand)；执行事件精简的落地状态见 [execution-events-review.md](execution-events-review.md#落地状态1209)。
