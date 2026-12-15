---
level: Practice
layer: Model
purpose: 文档引擎后端技术方案——engine.document 类结构、统一节点树存储（PostgreSQL 表、动态字段、Neo4j 图模型）、版本保存、校验库，以及智能文档 sdoc.doc 的 GraphQL 接口、视频生成任务、分享与助理工具
status: draft
version: 0.9.2
date: 2026-12-12
author: AI/architect
changelog:
  - 2026-12-12 | v0.9.2 剪辑改为插件：撤销 track / clip 节点，改为视图级 layer 与媒体参数；「剪辑视图的导出」改为「素材页的直接合成」
  - 2026-12-12 | v0.9.1 视图明细补剪辑视图的 track / clip 节点；视频生成补剪辑视图的直接合成路径（ffmpeg 滤镜图、阿里云 IMS）
  - 2026-12-12 | v0.9.0 新增「标识」：两套 ID 的适用表、UUIDv7 理由与生成、文档短码；视图明细拆为 page / layer / placement / anchor 节点并以 binds 关系绑定单元；sdoc_link、提案、视频生成、导入表增加 uid
  - 2026-12-12 | v0.8.0 kind 去掉 CHECK 改由种类注册表校验；ltree 不可用时的物化路径退路；对外一律 uid；类型 baseKind / extends 继承；新增 sdoc_import 表
  - 2026-12-12 | v0.7.1 5+1 改为哈希树底层分段（segment 修订，每修订至多 5 个子修订），删除包含 ≤ 5 校验
  - 2026-12-12 | v0.7.0 新增「时空」存储：内在时空存 props.spacetime 并派生 valid_time 与经纬度列；放置为 placed_in 关系（位姿、锚点等在关系 props）；Neo4j 补 location point 索引、validFrom / validTo、PLACED_IN 边与时空查询；PostGIS 按需引入；glTF / OpenUSD 导出另行设计
  - 2026-12-12 | v0.6.0 存储改为统一节点树：一切皆节点，表数量固定（sdoc_node、sdoc_node_rev、sdoc_version、sdoc_link、sdoc_field_index、sdoc_proposal 与业务表 sdoc_export、sdoc_share，全部建在 v700）；Git 式哈希树版本；动态字段存 props、可检索字段写类型化字段索引；Neo4j 只投影当前版本的关系图；类结构与接口随之更新（读取版本带 docId、新增 DocGraphQuery）；表统一 sdoc_ 前缀；补业界参照
  - 2026-12-12 | v0.5.0 新增「存储分工」（PG 存文档自身数据，Neo4j 存文档关系图并作关系查询主库，可从 PG 重建）；DocRef 深度上限 2 → 5，环与深度经 Neo4j 判定；REST 改为「接口」：GraphQL 为主、全局 SSE / AG-UI SSE / WebSocket 按 ADR-009、HTTP 辅助，不用 GraphQL 订阅；已核实能力补 GraphQL、Neo4j、实时通道
  - 2026-12-12 | v0.4.0 去掉分期内容（分期表、分期列、标题与正文中的第一期 / 后续标注），分期以 PRD、需求与任务文档为准；提案方法并入 DocEngine 接口；内置示例文档改由后端资源提供（SdocSampleService）
  - 2026-12-09 | v0.3.0 工作台改名智能文档：module.workbench → module.sdoc，wb_doc_* → sdoc_*，WbDoc* → Sdoc*，迁移 v700__sdoc_schema.sql，使用方 sdoc.user，接口 /api/sdoc/**、/api/public/sdoc/**，任务键 sdoc.doc.export.video，配置 aaf.sdoc.export.enabled，目录资源 sdoc/catalog
  - 2026-12-06 | v0.2.0 按第一期范围修订：迁移改为 v700__workbench_doc_schema.sql（v700-v799 工作台与文档引擎号段），提案与分享表移到后续迁移；删除 PPTX 导出（DocPptxWriter、pptx 任务、export_format 的 PPTX）；导出改写为视频生成（服务端 Playwright 逐帧截图 + ffmpeg 合成音轨），补帧哈希清单；各节标注第一期 / 后续
  - 2026-12-06 | v0.1.0 由占位补全：合并原 board-service.md 中仍有效的内容；引擎落 aaf-framework engine.document，业务落 aaf-api module.workbench，只保留引擎所需的业务回调端口
related:
  - document-engine.md
  - sense-ui-tech.md
  - ../framework/dsl/magic-dsl.md
  - scenario/aigc-publishing.md
scope:
  includes:
    - 模块划分与依赖方向、存储分工
    - engine.document 类结构、Java 接口、业务回调端口、表结构
    - 版本保存流程、引用抽取、校验库
    - sdoc.doc 的接口（GraphQL、实时通道、辅助 HTTP）、视频生成任务、分享、公开读取与 sdoc.dsl 助理工具
  excludes:
    - 概念定义与命名（见 document-engine.md 领域模型）、文档结构与指令语义（见 document-engine.md）
    - 前端包、组件目录内容、视图运行时、逐帧渲染协议的前端部分（见 sense-ui-tech.md）
    - AIGC 适配器细节（见 publishing-design.md）
gains:
  - 能判断一段后端代码属于 engine.document、sdoc.doc、sdoc.ui、sdoc.dsl 还是 module.ai.aigc
  - 能按本文建出引擎表与智能文档表，并实现一次版本保存（含引用抽取与使用方回调）
  - 能实现一次视频生成任务：签发渲染令牌、逐帧截图、ffmpeg 合成音轨、写帧哈希清单
---

# 文档引擎技术方案

功能设计见 [智能文档领域模型与文档引擎](document-engine.md)。本文只写后端；前端见 [Sense-UI 技术方案](sense-ui-tech.md)。

## 模块划分

| 位置 | 包 | 职责 |
|---|---|---|
| aaf-framework | `com.xuejiai.aaf.framework.engine.document` | 文档、不可变版本、引用表、提案；结构与引用校验；业务回调端口 `DocConsumerPort` |
| aaf-api | `com.xuejiai.aaf.module.sdoc.doc` | GraphQL 接口与辅助 HTTP、权限、使用方 `sdoc.user`、素材解析、Neo4j 关系投影、视频生成任务、分享与公开读取 |
| aaf-api | `com.xuejiai.aaf.module.sdoc.ui` | Sense-UI 组件目录加载与目录校验、界面生成 |
| aaf-api | `com.xuejiai.aaf.module.sdoc.dsl` | Magic 指令校验、助理工具 `doc_propose` |
| aaf-api | `com.xuejiai.aaf.module.ai.aigc` | AIGC 适配器（使用方 `aigc.project-object`、素材 `aigc.media-version`） |

依赖方向：`module.ai.aigc → module.sdoc.doc（api 包）→ framework.engine.document`；`sdoc.dsl → sdoc.ui、engine.document`。engine.document 不依赖任何 `module..`。

业务层都在 aaf-api，可直接调用文件、3D 场景清单、内容安全模块的服务接口，不为它们设端口。engine.document 只保留一个业务回调端口，因为 framework 不能依赖 aaf-api。

### 已核实可复用的能力

| 能力 | 位置 | 用法 |
|---|---|---|
| 引擎自带实体 | framework `engine.memory`（`MemoryAtom` → `ai_memory_atom`）、`engine.credit`、`engine.prompt`：实体、Repository、引擎接口与默认实现同包平铺 | engine.document 同样平铺；DDL 放 aaf-api，落在 v700-v799 号段 |
| 实体基类、审计、软删除 | aaf-common `BaseEntity`、framework `OperatorEntityListener` | 可变表继承 `BaseEntity`；版本与引用表不可变，不继承 |
| 操作者与组织上下文 | framework `security.OperatorContext`、`org.OrgContext` | 所有者与工作区判定 |
| 公开路径、限流 | framework `SecurityConfig` 整体放行 `/api/public/**`；`protection.@RateLimit` | 渲染会话、分享读取 |
| 异步任务 | framework `task.queue.TaskHandler`、Redis Stream 队列 | 视频生成 |
| 助理工具 | framework `intelligent.agent.port.ContextAwareToolHandler` | `doc_propose` |
| GraphQL | aaf-api 已引入 `spring-boot-starter-graphql`，`module.examples.neo4j.MovieGraphQlController` 为示例；webui `lib/api/graphql/client.ts` 的 `graphqlApi`（继承 `ApiClient`，带登录与错误处理） | sdoc 主接口；前端以 `graphqlApi.query` 作 TanStack Query 的查询函数 |
| Neo4j | aaf-framework、aaf-api 已引入 `spring-boot-starter-data-neo4j`，知识库图谱已在使用 | 文档关系图 |
| 实时通道 | [ADR-009](../adr/ADR-009-realtime-channel-convergence.md)：全局事件 SSE `/api/events/stream`、AG-UI Run SSE、WebSocket | 变化通知、对话、协同；sdoc 不新建通道 |
| 文件、3D 场景、内容安全 | aaf-api `module.system.file.api.FileRecordApi`、`module.ai.scene3d.SceneManifestRegistry`、内容安全服务 | sdoc.doc 直接调用 |

## engine.document

### 类结构

全部落在 aaf-framework `engine.document`：它们是通用的文档存储与图投影能力，不依赖任何业务模块；framework 已引入 JPA 与 Neo4j。`module.sdoc.doc` 只放接口、使用方、素材、视频生成、分享与示例。

| 类 | 职责 |
|---|---|
| `DocNode` | 节点当前状态（实体，`sdoc_node`）：文档、内容单元、视图都是节点 |
| `DocNodeRev` | 不可变节点修订（`sdoc_node_rev`） |
| `DocVersion` | 一次保存（`sdoc_version`），指向根修订 |
| `DocLink` | 关系与引用的当前状态（`sdoc_link`） |
| `DocFieldIndex` | 动态字段的可检索副本（`sdoc_field_index`） |
| `DocProposal` | 提案（`sdoc_proposal`） |
| `DocNodeRepository`、`DocNodeRevRepository`、`DocVersionRepository`、`DocLinkRepository`、`DocFieldIndexRepository`、`DocProposalRepository` | 数据访问 |
| `DocEngine`、`DefaultDocEngine` | 对外接口与实现：创建、保存版本、读取、提案 |
| `DocAssembler` | 文档 JSON 与节点、关系之间互相转换（含视图明细：页、图层、页内节点、锚点与 binds 关系）；按版本拼装文档 |
| `DocTreeDiffer` | 按节点 uid 与内容哈希比对出新增、修改、删除的节点与关系；计算修订哈希；按 5+1 为超过 5 个子项的修订生成分段 |
| `DocValidator` | 结构校验（JSON Schema）、ID 唯一、上限、类型字段校验、引用无环与逻辑深度 ≤ 5 |
| `DocTypeRegistry` | 读取并缓存类型文档的字段定义，类型变更时失效 |
| `DocFieldIndexer` | 保存时按类型定义写入字段索引，并写入内在时空派生列；后台回填与重建 |
| `DocFieldQueryBuilder` | 把视图的筛选、排序、分组定义翻译为参数化 SQL |
| `DocGraphProjector`、`DocGraphQuery` | Neo4j 投影与图查询（组合树、判环、反向链接、知识关联、素材使用） |
| `DocConsumerPort` | 业务回调端口，每个 `consumerKey` 一个实现 |
| `DocKind`、`DocLinkType`、`DocLinkMode`、`DocProposalStatus` | 枚举 |

### Java 接口

```java
package com.xuejiai.aaf.framework.engine.document;

public interface DocEngine {
    DocInfo create(DocCreateCommand command);
    /** 鉴权(WRITE) → 校验 → 比对 → 写节点、修订、字段索引、关系与版本 → 回调使用方 → 移动 head；同一事务。 */
    DocSnapshot saveVersion(DocSaveCommand command);
    /** 按使用方端口鉴权，无权抛 BusinessException。 */
    void checkAccess(Long docId, DocAccess access);
    /** 不经鉴权，仅供已完成鉴权的业务方（渲染会话、公开读取）。读取版本一律带 docId。 */
    DocSnapshot requireVersion(Long docId, Long versionId);
    java.util.List<DocLinkRecord> listLinks(Long docId, Long versionId, DocLinkType type);
    DocValidationReport validate(String docJson);
    DocProposalInfo propose(DocProposeCommand command);
    void rejectProposal(Long proposalId, String reason);
}

/** 图查询：数据来自 Neo4j 投影，只反映各文档当前版本。 */
public interface DocGraphQuery {
    DocComposition composition(java.util.UUID docUid, int depth);     // depth ≤ 5
    boolean wouldCycle(java.util.UUID parentUid, java.util.UUID childUid);
    java.util.List<java.util.UUID> backlinks(java.util.UUID uid);
    java.util.List<java.util.UUID> assetUsages(String source, String assetId);
    java.util.List<DocKnowledgeHit> knowledgeOf(java.util.UUID docUid, int depth);
}

/** 业务回调端口：engine.document 据此鉴权与回调，不依赖使用方。 */
public interface DocConsumerPort {
    String consumerKey();
    void checkAccess(DocAccessQuery query); // READ / WRITE / SHARE
    /** 与版本写入同一事务内调用；抛异常则整个保存回滚。 */
    void onVersionSaved(DocVersionSavedContext context);
}

public enum DocAccess { READ, WRITE, SHARE }
public record DocCreateCommand(String kind, String title, String purpose, String consumerKey, String consumerRef,
        Long spaceId, Long derivedFromId, String initialDocJson) {}
public record DocSaveCommand(Long docId, Long baseVersionId, String docJson, String commandBatchJson,
        Long proposalId, java.util.Map<String, Object> consumerOptions, String idempotencyKey) {} // 非提案保存时 proposalId 为空
public record DocAccessQuery(Long docId, String consumerKey, String consumerRef, DocAccess access) {}
public record DocVersionSavedContext(Long docId, Long versionId, String consumerKey, String consumerRef,
        java.util.List<DocLinkRecord> assetLinks, java.util.List<DocLinkRecord> docLinks,
        java.util.Map<String, Object> consumerOptions) {}
public record DocLinkRecord(DocLinkType type, String relatesType, java.util.UUID fromUid,
        java.util.UUID toUid, String assetSource, String assetId,
        DocLinkMode mode, Integer pinnedVersionNo, String viewId) {}
```

对外标识：GraphQL、URL 与前端一律使用 `uid`（UUID），内部 BIGINT `id` 不出现在任何接口响应中；`module.sdoc.doc` 在接口层把 uid 解析为内部 id 后调用 `DocEngine`。

`DocInfo`、`DocSnapshot`（meta、content、views 三段 JSON 与版本元数据）、`DocValidationReport`、`DocComposition`、`DocKnowledgeHit` 为只读 record。接口交换整份文档 JSON，存储时拆为节点与关系；前端的文档模型与指令引擎不感知节点存储。

| 使用方 | 实现位置 | 行为 |
|---|---|---|
| `sdoc.user` | `module.sdoc.doc` | 所有者可读写；同工作区成员按 `visibility` 可读；`onVersionSaved` 登记文件引用（developer 核实 `FileRecordApi` 的引用计数能力） |
| `aigc.project-object` | `module.ai.aigc` | 见 [S1 集成设计](scenario/aigc-publishing.md) |

## 存储分工

采用统一节点树：文档、子文档、内容单元、视图、模板、组件定义、插件、空间、知识点、标注、类型都是节点；种类与业务类型是数据，不是表，表的数量固定，新增业务类型不建表、不写迁移。

| 存储 | 存什么 | 读写方式 |
|---|---|---|
| PostgreSQL（真理源） | 节点当前状态、不可变节点修订、版本、关系当前状态、动态字段索引、提案；业务表（视频生成、分享） | 保存、版本、冲突判定、鉴权；按文档整份读取；按字段筛选排序；全文检索 |
| Neo4j（投影） | 各文档当前版本的关系图：组合、引用、派生、知识关联、素材使用、业务关系 | 组合树展开、引用环与深度判定、反向链接、影响分析、知识关联、助理查找相关内容 |

- 文档内部：章节、内容单元、视图都是本文档的节点，以 `parent_id` 组成树，一起做版本。
- 文档之间：子文档是独立文档、有自己的版本；父文档经 `contains` 关系以硬链接或软链接按顺序包含子文档，数量不限；同一子文档可被多个父文档包含。
- 版本采用 Git 式哈希树：改动一个节点，只写该节点及其到文档根路径上各节点的新修订，未变子树复用；文档版本即根修订。
- 5+1 是哈希树的底层结构：每个修订至多 5 个子修订，超出由引擎自动分段（见 [节点、修订与版本](#节点修订与版本)），应用层与图查询不可见。
- Neo4j 只投影当前版本，可从 PostgreSQL 全量重建。不属于任何文档内容的关系（如助理发现的相关文档）可直接以 Neo4j 为真理源，出现时逐项确定。
- 智能文档依赖 Neo4j，启用 sdoc 的部署必须提供 Neo4j。
- 订单、支付等强事务、结构固定的数据由对应业务模块用普通表保存，文档经引用指向，不做成节点。

业界参照：Salesforce 多租户元数据架构（`MT_Data` 通用列存值 + `MT_Indexes` 强类型索引透视表，见 [Platform Multitenant Architecture](https://architect.salesforce.com/fundamentals/platform-multitenant-architecture)）；Notion 块模型（一切皆块，类型、属性、有序子块与父指针，见 [The data model behind Notion](https://www.notion.com/blog/data-model-behind-notion)）；Jira `customfieldvalue` 的类型化值列；Magento 类型化 EAV 与按需生成的扁平表；Git 的内容寻址树。

## 表结构

v700-v799 为智能文档与文档引擎号段（见[架构约束](../../reference/dev/architecture-constraints.md#数据库迁移版本号规划)）。迁移放 aaf-api `db/migration/`，首个文件为 `v700__sdoc_schema.sql`，含下列全部表；后续变更在本号段内按落地顺序递增新建文件。引擎表与智能文档业务表统一使用 `sdoc_` 前缀。已核实：现有迁移中没有 `sdoc_` 表；富文本模块的 `doc_document`、`doc_document_version`、`doc_document_version_semantic_metadata`、`doc_link` 与之不冲突。审计与软删除列同项目约定，下文省略。

### 标识

只有需要在库外被引用的对象才有两套标识；表间关联一律用内部 BIGINT `id`。

| 表 | 内部 `id` | 对外标识 | 说明 |
|---|---|---|---|
| `sdoc_node` | ✓ | `uid`（UUIDv7）；文档根另有 `short_code` | 文档 JSON、指令、前端、GraphQL、URL、哈希树、Neo4j 都按 uid 引用 |
| `sdoc_link` | ✓ | `uid`（UUIDv7） | 前端 `Relation.id`，`relation.update` / `relation.remove` 按它引用 |
| `sdoc_proposal`、`sdoc_export`、`sdoc_import` | ✓ | `uid`（UUIDv7） | 经 GraphQL 对外暴露，不可枚举 |
| `sdoc_share` | ✓ | `slug` | 分享凭证 |
| `sdoc_version` | ✓ | 无 | 对外以「文档 uid + 版本号」定位 |
| `sdoc_node_rev`、`sdoc_field_index` | ✓ | 无 | 仅内部使用 |

- 采用 UUIDv7 的原因：指令在前端执行，新建对象在保存前就需要 ID（含离线编辑与助理提案）；浏览器无法可靠分配雪花 ID 的机器号；64 位整数在 JavaScript 中超过 2⁵³ 会丢精度；内置模板、示例与导入导出要求 ID 跨环境稳定；对外 ID 不可枚举。UUIDv7 前 48 位为时间戳，作为唯一索引不像 UUIDv4 那样频繁分裂索引页。
- 生成：前端与后端都需要 UUIDv7 实现（JDK 无内置；后端引入小型库或自行实现，前端同样）。
- 短码：仅文档根有，8 位 base62 随机码，新建文档时由服务端生成，唯一索引防重、冲突重试；生成后不变，文档删除后不回收。短码只用于定位，不授予权限，打开时按文档可见范围鉴权；对外公开仍走分享。离线新建的文档在首次同步时获得短码。内置文档（应用、目录、文件夹、类型、模块与组件定义等）用固定的英文名称作短码，各环境一致，规则见 [数字座舱 · 短码](cockpit.md#短码)；随机码与内置名称冲突时同样重试。
- 可读编号（如题目编号、课程编号）属应用层，由类型字段按类型或工作区递增，不进引擎。

### 节点、修订与版本

```sql
CREATE EXTENSION IF NOT EXISTS ltree;        -- 项目首次使用；数据库为外部提供，部署前核实是否支持，不支持时 path 改为 TEXT 物化路径，子树查询用前缀匹配

CREATE TABLE sdoc_node (               -- 节点当前状态
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    version INTEGER NOT NULL DEFAULT 0,      -- 乐观锁
    uid UUID NOT NULL,                       -- UUIDv7，全局唯一，即前端的文档 / 单元 / 视图 / 页 / 图层 / 页内节点 ID
    short_code VARCHAR(12),                  -- 仅文档根：8 位 base62 短码，用于 /sdoc/{code} 直接访问
    kind VARCHAR(16) NOT NULL,
    type_id BIGINT REFERENCES sdoc_node(id),          -- 业务类型（kind=type 的文档）
    semantic VARCHAR(48),                    -- 单元的语义类型；视图节点存视图种类
    root_id BIGINT NOT NULL REFERENCES sdoc_node(id), -- 所属文档根；文档根指向自己
    parent_id BIGINT REFERENCES sdoc_node(id),        -- 文档内部父节点；文档根为空
    path LTREE NOT NULL,                     -- 文档内路径
    sort_key VARCHAR(64) NOT NULL,           -- fractional index
    depth SMALLINT NOT NULL,
    title VARCHAR(500),
    text TEXT,                               -- 纯文本，含文本类字段值
    tsv TSVECTOR,                            -- 全文检索；中文分词沿用知识库现有方案（developer 核实）
    props JSONB NOT NULL DEFAULT '{}',       -- fields（字段值）、spacetime（内在时空）与布局、样式等
    valid_time TSTZRANGE,                    -- 派生自 props.spacetime：世界时间
    geo_lat DOUBLE PRECISION, geo_lon DOUBLE PRECISION, geo_alt DOUBLE PRECISION, -- 派生自 props.spacetime：WGS84
    head_rev_id BIGINT,                      -- 当前修订
    -- 以下仅文档根节点填写
    head_version_id BIGINT,
    purpose VARCHAR(64),
    consumer_key VARCHAR(64), consumer_ref VARCHAR(64),
    visibility VARCHAR(16),                  -- PRIVATE / WORKSPACE
    status VARCHAR(16),                      -- DRAFT / PUBLISHED / ARCHIVED
    space_id BIGINT REFERENCES sdoc_node(id),
    derived_from_id BIGINT REFERENCES sdoc_node(id),
    org_id BIGINT NOT NULL, workspace_id BIGINT, owner_id BIGINT NOT NULL,
    CONSTRAINT uk_sdoc_node_uid UNIQUE (uid)        -- kind 不加 CHECK：由引擎种类注册表校验，新增种类不需结构迁移
);
CREATE INDEX idx_sdoc_node_root ON sdoc_node (root_id, sort_key) WHERE deleted = FALSE;  -- 整份读取
CREATE INDEX idx_sdoc_node_path ON sdoc_node USING GIST (path);                         -- 子树
CREATE INDEX idx_sdoc_node_type ON sdoc_node (type_id) WHERE type_id IS NOT NULL;
CREATE INDEX idx_sdoc_node_list ON sdoc_node (workspace_id, kind, update_time DESC)
    WHERE deleted = FALSE AND parent_id IS NULL;                                                    -- 跨种类列表
CREATE INDEX idx_sdoc_node_tsv ON sdoc_node USING GIN (tsv);
CREATE INDEX idx_sdoc_node_valid_time ON sdoc_node USING GIST (valid_time) WHERE valid_time IS NOT NULL;
CREATE INDEX idx_sdoc_node_geo ON sdoc_node (geo_lat, geo_lon) WHERE geo_lat IS NOT NULL;
CREATE UNIQUE INDEX uk_sdoc_node_consumer ON sdoc_node (consumer_key, consumer_ref)
    WHERE deleted = FALSE AND consumer_ref IS NOT NULL;
CREATE UNIQUE INDEX uk_sdoc_node_short_code ON sdoc_node (short_code) WHERE short_code IS NOT NULL;

CREATE TABLE sdoc_node_rev (           -- 不可变
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    node_id BIGINT REFERENCES sdoc_node(id) ON DELETE RESTRICT,   -- 分段修订为空
    root_id BIGINT NOT NULL,                 -- 分区键
    rev_no INTEGER,                          -- 分段修订为空
    hash CHAR(64) NOT NULL,                  -- SHA-256(规范化 kind、type、semantic、title、text、props、children、links)
    kind VARCHAR(16) NOT NULL, type_id BIGINT, semantic VARCHAR(48),
    title VARCHAR(500), text TEXT,
    props JSONB NOT NULL,
    children JSONB NOT NULL DEFAULT '[]',    -- 有序子修订 ID，至多 5 个
    links JSONB NOT NULL DEFAULT '[]',       -- 本节点发出的关系（历史版本的关系随修订保存）
    create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_sdoc_node_rev_no UNIQUE (node_id, rev_no),
    CONSTRAINT ck_sdoc_node_rev_segment CHECK ((kind = 'segment') = (node_id IS NULL)),
    CONSTRAINT ck_sdoc_node_rev_fanout CHECK (jsonb_array_length(children) <= 5)
);

CREATE TABLE sdoc_version (            -- 不可变
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    doc_id BIGINT NOT NULL REFERENCES sdoc_node(id) ON DELETE RESTRICT,
    version_no INTEGER NOT NULL,
    parent_version_id BIGINT REFERENCES sdoc_version(id) ON DELETE RESTRICT,
    root_rev_id BIGINT NOT NULL REFERENCES sdoc_node_rev(id) ON DELETE RESTRICT,
    schema_version VARCHAR(8) NOT NULL,
    command_batch JSONB,                     -- 自 parent 以来的指令批
    proposal_id BIGINT,                      -- 外键见提案表
    idempotency_key VARCHAR(100),
    author_type VARCHAR(16) NOT NULL, author_id BIGINT NOT NULL,
    create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_sdoc_version_no UNIQUE (doc_id, version_no),
    CONSTRAINT uk_sdoc_version_idem UNIQUE (doc_id, idempotency_key)
);
```

- 同一节点内容未变（哈希相同）时复用上一修订，不写新行。
- 5+1 分段：节点的有序子项超过 5 个时，`DocTreeDiffer` 把它们按顺序切成 5 叉树，中间层是 `kind = 'segment'` 的分段修订（无对应节点，哈希仅覆盖其子修订）。按顺序切分保证插入或删除一个子项只影响一条分段路径；分段对 `sdoc_node`、`sdoc_link`、Neo4j 与前端不可见，拼装文档时展开。
- 文档根节点与 `type`、`widget` 等种类的文档共用同一张表；仅文档根填写的列对内部节点为空。
- 视图明细也是节点：视图节点（`view`，视角与视图级参数）下挂 `page`（背景、时长、配音引用、转场）、`layer`（名称、锁定、隐藏）、`placement`（组件、frame、样式、出现消失时间、动效、定时动作、组件参数，组合子项挂在父 placement 下）；三维视图的锚点为 `anchor`。分页视图的视图级轨道是直接挂在视图下的 `layer`（背景音乐、全片字幕）；媒体类 placement 的 `props` 另含入点出点、调速、音量、关键帧与效果引用。顺序用 `sort_key`，超过 5 项由哈希树分段。placement 绑定内容单元用 `binds` 关系（起点 placement，终点单元），删除单元时据此级联；自动投影视图没有明细。这样改动一个页内节点只写该行及其路径上的修订，「某单元出现在哪些页」直接查关系索引。
- 读取某个版本：从 `root_rev_id` 出发，以递归 CTE 沿 `children` 取出全部修订，再由 `DocAssembler` 拼成文档 JSON。拼装结果按 `(docId, versionId)` 缓存（Redis 或对象存储），缓存是派生数据。读取当前版本直接按 `root_id` 范围扫描节点表。

### 关系

```sql
CREATE TABLE sdoc_link (               -- 关系与引用的当前状态；历史在节点修订的 links 中
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    uid UUID NOT NULL,                       -- UUIDv7，即前端 Relation.id
    from_node_id BIGINT NOT NULL REFERENCES sdoc_node(id) ON DELETE CASCADE,
    from_root_id BIGINT NOT NULL,            -- 起点所属文档，分区键与投影单位
    link_type VARCHAR(16) NOT NULL,          -- contains / refers / derived_from / about / uses / placed_in / binds / relates
    relates_type VARCHAR(48),                -- relates 时的业务关系类型：讲解、配图、先后、链接、自定义
    to_node_id BIGINT REFERENCES sdoc_node(id) ON DELETE RESTRICT,
    to_asset_source VARCHAR(64), to_asset_id VARCHAR(100),   -- uses 时指向素材
    mode VARCHAR(8),                         -- HARD / SOFT（contains、refers）
    pinned_version_id BIGINT REFERENCES sdoc_version(id) ON DELETE RESTRICT,
    view_uid UUID,                           -- 引用指定的视图
    sort_order INTEGER,
    props JSONB NOT NULL DEFAULT '{}',       -- placed_in 时为位姿、尺寸、锚点、可见距离、显示时段
    org_id BIGINT NOT NULL, workspace_id BIGINT,
    CONSTRAINT ck_sdoc_link_target CHECK (
        (link_type = 'uses' AND to_asset_id IS NOT NULL AND to_node_id IS NULL)
        OR (link_type <> 'uses' AND to_node_id IS NOT NULL AND to_asset_id IS NULL))
);
CREATE INDEX idx_sdoc_link_from ON sdoc_link (from_root_id, link_type);
CREATE INDEX idx_sdoc_link_to ON sdoc_link (to_node_id, link_type) WHERE to_node_id IS NOT NULL;
CREATE INDEX idx_sdoc_link_asset ON sdoc_link (to_asset_source, to_asset_id) WHERE to_asset_id IS NOT NULL;
CREATE UNIQUE INDEX uk_sdoc_link_uid ON sdoc_link (uid);
```

被硬链接固定、被分享或视频生成引用的版本，其修订不得清理；判定依据为 `pinned_version_id` 与业务表的版本外键。

### 动态字段

字段定义存在类型文档（`kind=type`）的 `props.fields`，字段值存在实例节点的 `props.fields`，需要检索的字段另写一份到字段索引表。读取用 `props`，查询用索引。

类型定义示例：

```json
{
  "fields": [
    { "id": "f_subject", "label": "学科",   "dataType": "text",       "indexed": true,  "required": true },
    { "id": "f_diff",    "label": "难度",   "dataType": "number",     "indexed": true,  "min": 1, "max": 5 },
    { "id": "f_due",     "label": "截止",   "dataType": "time",       "indexed": true },
    { "id": "f_kn",      "label": "知识点", "dataType": "ref",        "indexed": true,  "refKind": "knowledge", "multiple": true },
    { "id": "f_answer",  "label": "答案",   "dataType": "richtext",   "indexed": false },
    { "id": "f_options", "label": "选项",   "dataType": "list<text>", "indexed": false }
  ]
}
```

- 类型可声明 `baseKind`（实例所属种类，保存时校验实例 `kind` 与之一致）与 `extends`（父类型）；`DocTypeRegistry` 展开继承链并缓存，字段、校验、索引按展开后的定义处理；继承无环、深度 ≤ 5；查询某类型的实例时包含其全部子类型。
- 字段 `id` 是稳定键，数据按它存；`label` 只用于显示。
- 基础数据类型固定为 text、number、time、bool、ref、richtext、list、file；业务类型可以无限多。
- 保存前按类型定义校验必填、数据类型、取值范围、引用目标种类；校验规则从字段定义生成，前后端同源。
- 文本类字段值并入节点 `text`，参与全文检索；语义检索沿用知识库向量管道。

```sql
CREATE TABLE sdoc_field_index (        -- 派生，可从 props 重建；与保存同事务同步写入
    node_id      BIGINT      NOT NULL REFERENCES sdoc_node(id) ON DELETE CASCADE,
    root_id      BIGINT      NOT NULL,       -- 分区键
    type_id      BIGINT      NOT NULL REFERENCES sdoc_node(id),
    field_id     VARCHAR(32) NOT NULL,
    seq          SMALLINT    NOT NULL DEFAULT 0,   -- 多值字段的序号
    v_text       TEXT,
    v_num        NUMERIC,
    v_time       TIMESTAMPTZ,
    v_bool       BOOLEAN,
    v_ref        BIGINT      REFERENCES sdoc_node(id),
    org_id       BIGINT      NOT NULL,       -- 冗余，供数据隔离过滤
    workspace_id BIGINT,
    PRIMARY KEY (node_id, field_id, seq)
);
CREATE INDEX idx_sdoc_fi_text ON sdoc_field_index (type_id, field_id, v_text) WHERE v_text IS NOT NULL;
CREATE INDEX idx_sdoc_fi_num  ON sdoc_field_index (type_id, field_id, v_num)  WHERE v_num  IS NOT NULL;
CREATE INDEX idx_sdoc_fi_time ON sdoc_field_index (type_id, field_id, v_time) WHERE v_time IS NOT NULL;
CREATE INDEX idx_sdoc_fi_bool ON sdoc_field_index (type_id, field_id, v_bool) WHERE v_bool IS NOT NULL;
CREATE INDEX idx_sdoc_fi_ref  ON sdoc_field_index (v_ref, field_id)           WHERE v_ref  IS NOT NULL;
```

一行只填一个值列，由字段数据类型决定；未声明 `indexed` 的字段（如富文本、列表）不写索引。

查询由视图的筛选、排序、分组定义经 `DocFieldQueryBuilder` 生成：字段只能取自类型定义，值一律参数绑定，每个条件是一次对字段索引的自连接。例如「学科为物理、难度不低于 3、按截止时间排序」：

```sql
SELECT n.id, n.title, due.v_time
FROM sdoc_node n
JOIN sdoc_field_index s ON s.node_id = n.id AND s.type_id = :type AND s.field_id = 'f_subject' AND s.v_text = :subject
JOIN sdoc_field_index d ON d.node_id = n.id AND d.type_id = :type AND d.field_id = 'f_diff' AND d.v_num >= :minDiff
LEFT JOIN sdoc_field_index due ON due.node_id = n.id AND due.field_id = 'f_due'
WHERE n.type_id = :type AND n.workspace_id = :ws AND n.deleted = FALSE
ORDER BY due.v_time
LIMIT 50;
```

| 字段变更 | 处理 |
|---|---|
| 新增字段 | 修改类型文档（产生新版本），不执行 DDL；已有实例视为空值 |
| 改显示名 | 只改 `label`，数据不动 |
| 开启索引 | 后台任务从 `props` 回填索引行 |
| 关闭索引 | 删除该字段的索引行 |
| 改数据类型 | 不原地修改：新建字段 `id`，以指令批转换旧值，完成后旧字段标记废弃 |
| 删除字段 | 先标记废弃并删除索引行，`props` 中的旧值由清理任务移除 |

类型定义由 `DocTypeRegistry` 在服务端缓存，类型文档保存后失效。单一类型实例达千万级且筛选频繁时，按实测为其建从字段索引派生的宽表或物化视图，不改变表数量固定的主结构。

### 时空

概念见 [领域模型 · 时空](domain-model.md#时空)。两类时空都随版本保存，查询用派生列或 Neo4j，读取用 `props`。

内在时空是所有种类通用的内置标准属性，存节点 `props.spacetime`，不走类型定义的动态字段：

```json
{
  "spacetime": {
    "time": { "from": "1919-05-04", "to": "1919-06-28", "precision": "day" },
    "place": { "lat": 39.9087, "lon": 116.3975, "alt": 44, "name": "北京" }
  }
}
```

- `precision` 支持 year、month、day、minute 及「约」（`approx: true`），派生列按精度展开为区间。
- 保存时由 `DocFieldIndexer` 一并写入 `sdoc_node` 的派生列：`valid_time` 支持「某时段内」查询，经纬度列支持矩形范围筛选。需要 PG 侧距离与多边形查询时再引入 PostGIS（当前迁移中未使用）；距离与「附近」查询先走 Neo4j。

放置存为 `sdoc_link` 中 `link_type = 'placed_in'` 的关系，起点是空间文档，终点是被放置的文档或单元，历史随空间文档的节点修订保存：

```json
{
  "pose": { "position": [1.2, 0, -3.5], "rotation": [0, 0.707, 0, 0.707], "scale": [1, 1, 1] },
  "size": [0.6, 0.4, 0.02],
  "anchor": { "kind": "space" },
  "visibleWithin": 12,
  "lod": "card",
  "during": { "from": "2026-12-20T09:00:00Z", "to": "2026-12-20T11:00:00Z" }
}
```

- 坐标系由空间文档的 `props.space` 定义（`canvas2d`、`cartesian3d`〔单位、原点、朝向〕或 `geo`）；`rotation` 为四元数。
- 锚点 `anchor.kind` 取 `space`（空间坐标）、`geo`（经纬度）、`plane`、`image`（图像标记）、`device`；现实世界锚用于 AR，持久化的是锚的标识与参数，会话内的运行时锚不入库。
- 空间类视图（`space3d`、`ar`、`xr-scene`）的视图节点 `props` 只存相机、环境、样式等呈现参数，摆放一律读取放置关系。
- 空间文档可按版本导出为 glTF 或 OpenUSD 场景，供外部元宇宙平台渲染，与视频生成同属「按版本渲染、结果不回写」，接口另行设计。

### 规模

- 读取版本一律带 `(docId, versionId)`。到量后节点、修订、字段索引、关系表按所属文档根 ID 哈希分区，与类型数量无关；更大规模时以文档根或租户为分片键横向扩展。
- JSONB 列使用 lz4 压缩；超过保留期且未被固定引用的历史修订可归档到对象存储，修订行保留指针。
- 版本保留策略按种类配置（`aaf.sdoc.retention.{kind}`：全部 / 仅最新 / 里程碑），标注与知识点默认仅最新。

### 提案与业务表

```sql
CREATE TABLE sdoc_proposal (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    uid UUID NOT NULL UNIQUE,                -- 对外标识
    version INTEGER NOT NULL DEFAULT 0,
    doc_id BIGINT NOT NULL REFERENCES sdoc_node(id) ON DELETE RESTRICT,
    base_version_id BIGINT REFERENCES sdoc_version(id) ON DELETE RESTRICT,
    command_batch JSONB NOT NULL,
    intent JSONB NOT NULL,                   -- { scene, purpose, template, views, widgets }
    summary VARCHAR(1000),
    status VARCHAR(16) NOT NULL,
    source_kind VARCHAR(32) NOT NULL,        -- AGENT_TOOL / EXECUTION_RUN
    source_ref VARCHAR(100),
    applied_version_id BIGINT REFERENCES sdoc_version(id) ON DELETE RESTRICT,
    author_type VARCHAR(16) NOT NULL, author_id BIGINT NOT NULL,
    CONSTRAINT ck_sdoc_proposal_status CHECK (status IN ('PENDING', 'APPLIED', 'REJECTED', 'STALE'))
);
ALTER TABLE sdoc_version ADD CONSTRAINT fk_sdoc_version_proposal
    FOREIGN KEY (proposal_id) REFERENCES sdoc_proposal(id) ON DELETE RESTRICT;

CREATE TABLE sdoc_export (                   -- 视频生成任务
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    uid UUID NOT NULL UNIQUE,                -- 对外标识
    version INTEGER NOT NULL DEFAULT 0,
    doc_id BIGINT NOT NULL REFERENCES sdoc_node(id) ON DELETE RESTRICT,
    version_id BIGINT NOT NULL REFERENCES sdoc_version(id) ON DELETE RESTRICT,
    view_uid UUID NOT NULL,                  -- 实际渲染的 paged 视图
    export_format VARCHAR(8) NOT NULL,       -- MP4
    options_hash CHAR(64) NOT NULL,          -- fps、分辨率、是否带字幕的规范化哈希，用于结果复用
    status VARCHAR(16) NOT NULL,             -- PENDING / RUNNING / SUCCEEDED / FAILED
    progress INTEGER NOT NULL DEFAULT 0,     -- 已渲染帧 / 总帧数 × 100
    task_id VARCHAR(64),
    result_file_id BIGINT,
    frame_manifest_file_id BIGINT,           -- 帧哈希清单 JSON
    duration_ms BIGINT, frame_count INTEGER,
    failure_code VARCHAR(64), failure_detail VARCHAR(1000),
    retry_of_export_id BIGINT REFERENCES sdoc_export(id) ON DELETE RESTRICT,
    consumer_key VARCHAR(64) NOT NULL, consumer_ref VARCHAR(64),
    idempotency_key VARCHAR(100) NOT NULL,
    CONSTRAINT uk_sdoc_export_idem UNIQUE (idempotency_key),
    CONSTRAINT ck_sdoc_export_format CHECK (export_format IN ('MP4')),
    CONSTRAINT ck_sdoc_export_status CHECK (status IN ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED'))
);
CREATE INDEX idx_sdoc_export_reuse ON sdoc_export (version_id, view_uid, options_hash, status);

CREATE TABLE sdoc_share (                    -- 分享链接（sdoc.user 文档）
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    version INTEGER NOT NULL DEFAULT 0,
    doc_id BIGINT NOT NULL REFERENCES sdoc_node(id) ON DELETE RESTRICT,
    slug VARCHAR(16) NOT NULL,               -- 12 位 base62，首次分享生成后不变
    version_id BIGINT NOT NULL REFERENCES sdoc_version(id) ON DELETE RESTRICT,
    view_uid UUID,                           -- 打开时的视图，空为默认
    visibility VARCHAR(16) NOT NULL,         -- PUBLIC / LOGIN
    status VARCHAR(16) NOT NULL,             -- ACTIVE / REVOKED
    revoke_reason VARCHAR(500), revoke_time TIMESTAMP(6),
    CONSTRAINT uk_sdoc_share_slug UNIQUE (slug),
    CONSTRAINT ck_sdoc_share_status CHECK (status IN ('ACTIVE', 'REVOKED'))
);
CREATE UNIQUE INDEX uk_sdoc_share_doc ON sdoc_share (doc_id) WHERE deleted = FALSE;

CREATE TABLE sdoc_import (                   -- 课件导入任务（S4）
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    uid UUID NOT NULL UNIQUE,                -- 对外标识
    version INTEGER NOT NULL DEFAULT 0,
    source_file_id BIGINT NOT NULL,          -- 原文件
    source_format VARCHAR(8) NOT NULL,       -- PDF / PPTX / PPT
    target_doc_id BIGINT REFERENCES sdoc_node(id) ON DELETE RESTRICT,  -- 生成的课程文档
    status VARCHAR(16) NOT NULL,             -- PENDING / RUNNING / SUCCEEDED / FAILED
    progress INTEGER NOT NULL DEFAULT 0,
    page_count INTEGER,
    report JSONB,                            -- 导入报告：栅格化元素、近似动画、替换字体等
    failure_code VARCHAR(64), failure_detail VARCHAR(1000),
    idempotency_key VARCHAR(100) NOT NULL,
    org_id BIGINT NOT NULL, workspace_id BIGINT, owner_id BIGINT NOT NULL,
    CONSTRAINT uk_sdoc_import_idem UNIQUE (idempotency_key),
    CONSTRAINT ck_sdoc_import_status CHECK (status IN ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED'))
);
```

### Neo4j 图模型

只投影当前版本；PostgreSQL 中的字段索引、修订、版本、文档内部父子树与顺序都不进图。

- 标签：`:Node` 加种类标签 `:Document`、`:Template`、`:Space`、`:Knowledge`、`:Annotation`、`:Widget`、`:Plugin`、`:Type`、`:Unit`；外部素材为 `:Asset`。业务类型用属性 `typeUid`，不做标签。
- 只投影参与了关系的单元（被引用、关联知识点、与其他单元有业务关系、使用素材）；普通段落不进图。
- 节点属性：`uid`、`shortCode`（仅文档）、`kind`、`typeUid`、`docUid`（所属文档；文档节点为自身）、`title`、`semantic`、`orgId`、`workspaceId`、`visibility`、`projectedVersionNo`（仅文档）、`validFrom` / `validTo`（世界时间）、`location`（WGS84 `point`）、声明为需索引的业务标量 `f_*`（不建索引，供遍历后就地过滤）。
- 有内在时空或被放置的单元也投影，便于时空查询。

| 边 | 起点 → 终点 | 属性 |
|---|---|---|
| `CONTAINS` | 文档 → 子文档 | `mode`、`pinnedVersion`、`order` |
| `REFERS` | 单元 → 文档或单元 | `mode`、`pinnedVersion`、`viewId` |
| `DERIVED_FROM` | 节点 → 来源节点 | 来源版本号 |
| `ABOUT` | 单元或文档 → 知识点 | `source`（内容中写明 / 助理发现） |
| `USES` | 单元 → 素材 | — |
| `PLACED_IN` | 空间 → 文档或单元 | `position`、`rotation`、`scale`、`anchorKind`、`visibleWithin`、`lod` |
| `RELATES` | 单元 ↔ 单元、文档 ↔ 文档 | `type`（讲解、配图、先后、链接、自定义） |

```cypher
CREATE CONSTRAINT node_uid IF NOT EXISTS FOR (n:Node) REQUIRE n.uid IS UNIQUE;
CREATE INDEX node_doc  IF NOT EXISTS FOR (n:Node) ON (n.docUid);
CREATE INDEX node_type IF NOT EXISTS FOR (n:Node) ON (n.typeUid);
CREATE INDEX node_ws   IF NOT EXISTS FOR (n:Node) ON (n.workspaceId);
CREATE CONSTRAINT asset_key IF NOT EXISTS FOR (a:Asset) REQUIRE (a.source, a.id) IS UNIQUE;
CREATE POINT INDEX node_location IF NOT EXISTS FOR (n:Node) ON (n.location);

// 组合树
MATCH p = (:Document {uid: $docUid})-[:CONTAINS*1..5]->(:Document) RETURN p;

// 保存前判环：新增的子文档能否沿包含回到自己
MATCH (child:Document {uid: $childUid}), (self:Document {uid: $docUid})
RETURN exists((child)-[:CONTAINS*1..5]->(self)) AS cycle;

// 反向链接
MATCH (src:Node)-[:REFERS|CONTAINS]->(:Node {uid: $uid}) RETURN DISTINCT src.docUid;

// 文档及其子文档涉及的知识点
MATCH (:Document {uid: $docUid})-[:CONTAINS*0..5]->(d:Document)
MATCH (u:Node {docUid: d.uid})-[:ABOUT]->(k:Knowledge)
RETURN k.uid, k.title, count(*) AS weight ORDER BY weight DESC;

// 素材被哪些文档使用
MATCH (u:Node)-[:USES]->(:Asset {source: $source, id: $assetId}) RETURN DISTINCT u.docUid;

// 某空间里放置了什么
MATCH (:Space {uid: $spaceUid})-[p:PLACED_IN]->(n:Node) RETURN n.uid, n.title, p.position, p.lod;

// 附近发生过的事件（半径米），按世界时间排序
MATCH (n:Node) WHERE point.distance(n.location, point({latitude: $lat, longitude: $lon})) < $radius
RETURN n.uid, n.title, n.validFrom ORDER BY n.validFrom;
```

投影（`DocGraphProjector`，保存事务提交后执行，以文档为单位整体替换，一个 Neo4j 事务）：`MERGE` 文档节点并更新属性 → 删除本文档发出的边与不再参与关系的本文档单元 → `UNWIND` 写入当前版本的节点与边 → 写 `projectedVersionNo`；已不小于本次版本号则整体跳过（幂等）。全量重建时对每份文档按 PostgreSQL 当前版本执行同一流程。

## 版本保存

```text
mutation saveSdocVersion（sdoc.doc）
  → DocEngine.checkAccess(WRITE)
  → sdoc.ui 目录校验：语义类型、视图种类、组件、动作、动效、模板与槽位
  → sdoc.doc 素材：按 AssetRef.source 找 DocAssetSource 鉴权并回填 hint；锚点部件查场景清单
  → DocEngine.saveVersion（PostgreSQL 事务）
       幂等键已存在 → 返回首次结果
       基线 = head？否 → VERSION_CONFLICT
       DocValidator：JSON Schema、ID 唯一、上限、类型字段校验、引用无环与逻辑深度 ≤ 5（DocGraphQuery）
       DocAssembler：文档 JSON → 节点与关系
       DocTreeDiffer：按 uid + 哈希与当前节点比对 → 新增 / 修改 / 删除
       写变化节点的当前行与新修订，沿路径到文档根写新修订；删除的节点软删除
       DocFieldIndexer：变化节点的字段索引删旧写新
       sdoc_link 按增量更新
       写 sdoc_version（root_rev_id、指令批、幂等键）
       DocConsumerPort.onVersionSaved（同事务）
       proposalId 非空 → 提案 APPLIED、applied_version_id；同文档其他 PENDING 提案 → STALE
       移动 head_version_id
  → 事务提交后：DocGraphProjector 投影；发布全局事件 sdoc.doc.version-saved
```

关系抽取规则（`DocAssembler`）：

- `uses`：内容单元 `data` 中的 `AssetRef`，以及视图背景、节点 `props` 中的 `AssetRef`；按 `(source, id)` 去重。
- `refers`、`contains`：`doc-ref` 单元与 `viewport` 节点的 `props.ref`；`doc = "self"` 不入表。
- `relates`、`about`、`derived_from`：内容中的 `relations` 与单元、文档的来源。
- `placed_in`：空间文档内容中 `kind = "placed_in"` 的关系，位姿等写入关系 `props`。
- `binds`：分页视图页内节点的 `bind` 与三维锚点的 `unit`；属于呈现层，不投影到 Neo4j。
- 渲染会话与公开读取的素材白名单，取该版本修订中的 `uses` 关系。

## 校验库

- 依赖 `com.networknt:json-schema-validator`，仅 aaf-framework 引用（待登记到 aaf-dependencies）。
- `doc.v1.schema.json` 与 `doc-command.v1.schema.json` 由 `@aaf/sense-ui/core` 的 zod schema 生成，复制到 aaf-framework `src/main/resources/engine/document/schema/`；CI 比对与生成物一致。
- 组件、视图、动效、模板目录 JSON 复制到 aaf-api `src/main/resources/sdoc/catalog/`，由 sdoc.ui 读取。
- 业务字段校验不依赖静态 schema，由 `DocTypeRegistry` 中的类型定义在运行时生成。

## sdoc.doc

### 包结构

```text
module/sdoc/doc/
├─ api/          DocAssetSource（素材来源 SPI）、SdocExportApi、SdocExportCompletedEvent
├─ controller/   SdocController、SdocExportController、SdocRenderSessionController、SdocShareController、SdocPublicController
├─ service/      SdocService、SdocAssetService、SdocUserDocConsumer、SysFileDocAssetSource、SdocShareService、SdocSampleService
├─ export/       DocRenderTokenService、DocFrameRenderer（Playwright）、DocVideoComposer（ffmpeg）、DocVideoExportTaskHandler
├─ domain/       SdocExport、SdocShare
├─ repository/
└─ vo/
```

内置示例文档由后端提供：文档 JSON 放 aaf-api `src/main/resources/sdoc/samples/*.doc.json`，`SdocSampleService` 启动时加载并按 `DocValidator` 与目录校验，不合法即启动失败；「从示例创建」以示例 JSON 为初始内容新建 `sdoc.user` 文档，示例本身不入库。

```java
package com.xuejiai.aaf.module.sdoc.doc.api;

/** 素材来源：每个 AssetRef.source 一个实现：sys.file、scene3d.scene（sdoc.doc）、aigc.media-version（module.ai.aigc）。 */
public interface DocAssetSource {
    String source();
    /** mode=MEMBER 按当前用户鉴权；mode=PUBLIC 只解析调用方给出的白名单（来自该版本修订中的 uses 关系），渲染会话也用此模式。 */
    java.util.List<DocResolvedAsset> resolve(DocAssetQuery query);
}

public record DocAssetQuery(String mode, java.util.List<DocAssetKey> refs, Long versionId) {}
public record DocAssetKey(String source, String id) {}
public record DocResolvedAsset(String source, String id, String status, // OK | MISSING | FORBIDDEN
        String url, String mimeType, Integer width, Integer height, Long durationMs,
        java.util.Map<String, java.util.List<String>> capabilities) {} // model：parts / animations / expressions / materials

/** 视频生成入口：sdoc.doc 自己的接口与 AIGC 都经此提交。 */
public interface SdocExportApi {
    SdocExportInfo submit(SdocExportCommand command);
    SdocExportInfo retry(Long exportId, String idempotencyKey);
    SdocExportInfo get(Long exportId);
}

public record SdocExportCommand(Long versionId, String viewId, // viewId 为空取第一个 paged 视图
        int fps, boolean withCaptions, boolean force, // force=true 跳过结果复用，用于两次生成比对
        String consumerKey, String consumerRef, String idempotencyKey) {}
public record SdocExportInfo(Long id, Long versionId, String viewId, String status, int progress,
        Long resultFileId, Long frameManifestFileId, Long durationMs, String failureCode) {}
public record SdocExportCompletedEvent(String eventId, Long exportId, String consumerKey, String consumerRef,
        String status, Long fileId, Long durationMs) {}
```

`DocAssetSource` 与 `SdocExportApi` 是 sdoc.doc 与使用方之间的业务接口（同在 aaf-api，C1 决策树中的同步 Service 接口），不是 framework 端口。

### 接口

GraphQL 为主接口，实时变化走 [ADR-009](../adr/ADR-009-realtime-channel-convergence.md) 已有通道，HTTP 只承担 GraphQL 不适合的部分；不使用 GraphQL 订阅（订阅需新开 WebSocket 通道，与 ADR-009 冲突）。

| 通道 | 用途 |
|---|---|
| GraphQL（`/graphql`，HTTP） | 全部查询与修改，schema 文件 `graphql/sdoc.graphqls` |
| 全局事件 SSE | 视频生成进度与结果、文档新版本等变化通知，事件类型前缀 `sdoc.` |
| AG-UI Run SSE | 智能文档页的对话，沿用 `/agui/run` |
| WebSocket | 多人协同与在线感知 |
| HTTP | 渲染会话（Playwright 用令牌访问）、文件上传下载（素材、MP4、帧清单）、公开分享读取（匿名、限流） |

GraphQL 操作：

| 类型 | 操作 | 说明 |
|---|---|---|
| Query | `sdocDocs(purpose, kind, page)` | 我的文档与我的模板 |
| Query | `sdocDoc(id)` | 文档头、当前版本、可用视图 |
| Query | `sdocVersions(docId, page)` | 版本列表（前端复用 `DocumentVersionHistory`） |
| Query | `sdocVersion(id)` | 版本快照 + 已解析素材 + 被引文档摘要 |
| Query | `sdocComposition(docId, versionId, depth)` | 组合树（Neo4j）及各子文档版本摘要 |
| Query | `sdocBacklinks(docId)`、`sdocAssetUsages(source, assetId)` | 引用本文档的文档；使用某素材的文档（Neo4j） |
| Query | `sdocSamples`、`senseCatalog` | 内置示例列表；组件 / 视图 / 动效 / 模板目录 |
| Query | `sdocExport(id)`、`sdocProposals(docId, status)` | 视频生成进度与结果；提案 |
| Mutation | `createSdocDoc(input)` | 新建 `sdoc.user` 文档：空白、从示例或从模板 |
| Mutation | `saveSdocVersion(input)` | 保存新版本（基线、文档 JSON、指令批、幂等键） |
| Mutation | `submitSdocExport(input)`、`retrySdocExport(id)` | 提交与重试视频生成 |
| Mutation | `rejectSdocProposal(id, reason)` | 放弃提案 |
| Mutation | `shareSdocDoc(input)`、`revokeSdocShare(id)` | 分享或切换分享版本；撤销分享 |

HTTP 端点：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/public/sdoc/render-sessions/{token}` | 渲染页读取快照，只认渲染令牌 |
| GET | `/api/public/sdoc/shares/{slug}` | 公开读取分享，匿名可达，限流 |

- 标识：文档参数接受 uid 或短码；版本以 `(docUid, versionNo)` 定位；提案、视频生成、导入任务以各自 uid 定位。
- 文档的 meta、content、views 以 `JSON` 标量传输，由前后端各自按 schema 校验；文档头、版本、引用、组合树、任务等为强类型。
- 错误经 GraphQL `errors[].extensions.code` 返回：`VERSION_CONFLICT`（基线过期）、`VALIDATION_FAILED`（附字段级问题列表）、`FORBIDDEN`、`NOT_FOUND`。
- 所有 sdoc 操作先经 `DocEngine.checkAccess`。使用方自有的发布、导出入口（如 AIGC 站点页）留在使用方模块，保存版本统一走 `saveSdocVersion`。权限码种子随 aaf-api `db/seed` 登记，版本号落在 v700-v799。
- GraphQL 基础设施（schema 组织、鉴权接入、错误映射、分页约定、`@BatchMapping` 批量加载，前端查询键与类型生成）是 sdoc 的前置工作，项目中此前只有示例。

### 视频生成

走服务端 Playwright + ffmpeg，选择理由见 [AAF-139 需求](../../task/v0.13/AAF-139/requirement.md) 与下文「路径选择」。

```text
mutation submitSdocExport
  → checkAccess(READ)；取版本与第一个 paged 视图（无则 VALIDATION_FAILED）
  → 未指定 force 且同 (version_id, view_uid, options_hash) 已 SUCCEEDED？是 → 直接返回该记录
  → 写 sdoc_export(PENDING)，提交后入队 sdoc.doc.export.video

DocVideoExportTaskHandler
  → RUNNING；DocRenderTokenService 签发令牌（Redis，TTL = 任务超时，绑定版本、视图、fps、字幕开关、素材白名单）
  → DocFrameRenderer：Playwright 打开 /render/doc/{token}，等待 __aafDocRender.ready → RenderManifest
       for frame in 0 until frameCount：await seek(frame) → screenshot(PNG) → SHA-256 写帧清单 → 写入 ffmpeg stdin
       每 30 帧回写 progress
  → DocVideoComposer：ffmpeg 读 image2pipe + 按 manifest.audio 混音 → MP4
  → FileRecordApi 落 MP4 与帧清单；SUCCEEDED；提交后发布 SdocExportCompletedEvent 与全局事件 sdoc.export.*（进度同样经全局事件推送）
  → 任一步异常：FAILED + failure_code（FRAME_TIMEOUT / ASSET_MISSING / RENDER_CRASH / ENCODE_FAILED / TIMEOUT）
```

- 前端渲染页与握手协议见 [Sense-UI 技术方案 · 逐帧渲染协议](sense-ui-tech.md#逐帧渲染协议)；后端只调用 `ready`、`seek`，不理解文档内容。
- 浏览器参数（确定性前提）：固定 Playwright 版本携带的 Chromium；`--disable-gpu`（软件光栅）、`--force-color-profile=srgb`、`--font-render-hinting=none`、`--autoplay-policy=no-user-gesture-required`；`viewport = design.width × design.height`，`deviceScaleFactor = 1`；字体随 webui 自托管，镜像不依赖系统字体。
- ffmpeg：视频 `-f image2pipe -framerate {fps} -i -`，`libx264 -pix_fmt yuv420p -crf 20`；音频按 manifest 每段 `adelay={startMs}`、`atrim` 后 `amix`，`aac 192k`，总长 `-t {durationMs}`。音频不经浏览器录制，由时间线确定性摆放，因此音画偏差只来自帧量化（≤ 1 帧）。
- 帧清单：`{ fps, width, height, frameCount, frames: [{ n, sha256 }] }`。同一版本、同一选项两次生成按 `n` 比对；含视频解码的帧另按像素差判定（阈值见 AAF-139 需求）。
- 重试：`retry` 新建一条 `retry_of_export_id` 指向原记录的任务，原记录不改。
- `TaskHandler` 只在 `aaf.sdoc.export.enabled=true` 的节点注册；Redis Stream 能否按任务类型选择性消费需 developer 核实，不支持时先单节点承担。每节点并发 1。
- 运行镜像：启用导出的节点需要 Playwright Chromium 与系统依赖、ffmpeg；作为单独镜像变体（或同镜像加 profile）构建，不进默认镜像。

#### 素材页的直接合成

启用剪辑插件、以素材为主的分页视图，导出除了逐帧截图外，可选按节点时间线直接合成：

- ffmpeg 滤镜图：由图层（轨道）与媒体节点生成 `trim`、`setpts`、`overlay`、`xfade`、`amix` 组成的滤镜图，不经浏览器，速度快。
- 阿里云智能媒体服务（IMS）剪辑合成：把图层与媒体节点转换为 IMS Timeline 提交云端合成，适合长视频与批量生成。

按页选择路径：含 DOM 动画组件（文字动效、版式组件）的页走逐帧截图，只有媒体节点的页可直接合成；结果都写入同一张视频生成任务表。

#### 路径选择

| 维度 | 服务端 Playwright + ffmpeg | 浏览器端 WebCodecs 本地导出 |
|---|---|---|
| 与预览同一渲染路径 | 是：截图拿到的就是 DOM 渲染结果 | 否：WebCodecs 只接受 canvas / 视频帧，分页视图是 DOM，需要 DOM 光栅化（foreignObject）或第二套 canvas 渲染器，`<video>` 与跨域图片还需单独处理 |
| 确定性 | 高：固定 Chromium 版本、软件光栅、固定字体，可做帧哈希验收 | 低：结果随用户浏览器、GPU、字体变化，跨机不可比 |
| 音轨 | ffmpeg 按时间线混音，成熟 | 需 `AudioEncoder` + mp4 封装库；Firefox 无 AAC 编码，Safari 支持不全 |
| 依赖与镜像 | 导出节点需 Chromium + ffmpeg，镜像增大数百 MB；增加一张任务表 | 无后端新增依赖；前端加封装库 |
| 失败与重试 | 任务表记录状态，可重试、可复用 | 关页即中断，状态只在本地 |
| 对其他使用方 | AIGC 交付、批量生成可直接复用 | 只适合个人本地导出 |

选服务端 Playwright。「尝试实现」要回答的是逐帧确定性渲染能否成立，这要求导出与预览共用 DOM 渲染路径且结果可重复比对；WebCodecs 在这两点上都需要先解决 DOM 光栅化问题，风险更大。镜像成本以「导出节点单独镜像变体、默认关闭」控制。WebCodecs 本地导出作为可选扩展，复用同一 `FrameClock` 与就绪握手。

## sdoc.dsl：助理工具

`DocProposeTool` 实现 `ContextAwareToolHandler`，工具名 `doc_propose`：

- 参数：`docId`（空则新建 `sdoc.user` 文档，基线为空文档）、`baseVersionId`、`intent`、`commands`、`summary`、`open`（建议打开的视图）。
- 参数 JSON Schema 由 `MagicCommandValidator` 从目录生成，助理可用指令子集：`meta.update`、`template.apply`、`view.add`（仅目录中的视图预设）、`view.setDefault`、`node.setWidget`（仅兼容组件）、`unit.*`、`node.setMotion`（预设枚举）、`action.add`（动作枚举）、`anchor.set`。不开放自由 `node.add` 与 `frame`，版式只来自模板。
- 校验：`doc-command.v1` 结构 → sdoc.ui 目录 → 助理子集；失败返回字段级问题，助理最多自修 2 次；成功后 `DocEngine.propose`，返回 `{ docId, baseVersionId, proposalId, intent, commands, open }`。
- 指令只在前端执行；服务端发现不了「执行后才暴露」的问题（如模板展开后超出节点上限），由前端应用时报错并允许放弃提案兜底。
- 挂载与授权按 [技能与工具解析](../framework/intelligent/skill/skill-tool-resolution.md) 声明。

## 分享与公开读取

- 分享只服务 `sdoc.user` 文档；AIGC 项目内的演示走 AIGC 站点页。
- `PUBLIC` 分享前调用内容安全服务检查文本与素材；全部外部 `DocRef` 必须为硬链接。
- 公开读取：`slug` → `ACTIVE`？否则 404（不区分不存在与已撤销）→ `LOGIN` 需登录 → `DocEngine.requireVersion(docId, versionId)` → 素材白名单 = 该版本修订中的 `uses` 关系 → `DocAssetSource.resolve(PUBLIC)` 签发短期 URL（TTL 1 小时）→ 硬链接的被引文档按同一规则递归读取（深度 ≤ 2）。响应不含内部 ID。

## 与富文本文档的关系

现有 `module.document`（表 `doc_document`，19 个后端使用方）本轮不动，本引擎另建表。长期收敛方向：富文本文档成为文档引擎的一种视图（富文本视图），`module.document` 迁入 `module.sdoc.doc`，数据迁移到 `sdoc_*`。已登记到 [改进意见](../../prd/improvements.md#智能文档sdoc与文档引擎的长期收敛项)。
