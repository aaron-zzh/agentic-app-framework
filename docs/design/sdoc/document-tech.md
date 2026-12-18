---
level: Practice
layer: Model
purpose: 文档引擎后端技术方案——engine.document 类结构、真理层与投影层分离的存储（内容寻址版本对象、PostgreSQL 表、动态字段、知识关联、Neo4j 关系投影）、版本保存、校验库，以及智能文档 sdoc.doc 的 GraphQL 接口、视频生成任务、分享与助理工具
status: draft
version: 0.14.1
date: 2026-12-14
author: AI/architect
changelog:
  - 2026-12-14 | v0.14.1 「接口」版本历史落地：sdocVersions / sdocVersion 以 ref 定位，DocAssembler 拼装；前端只复用 DocumentDiffViewer，比较前按键排序
  - 2026-12-14 | v0.14.0 「接口」补结构校验：新建与保存按类型 schema 校验（DocValidator，networknt json-schema-validator 3.x），失败附 extensions.issues；分区加 mine
  - 2026-12-14 | v0.13.0 新增「权限」：沿用四层授权，以头为权限边界，补字段级 access 方案与 Neo4j 不参与判定的理由、分步落地；权限码种子 v701
  - 2026-12-14 | v0.12.0 sdoc_doc 是「头」的登记表：头是节点的角色，节点与文档共用 uid 空间，经 doc.extract / doc.inline 提升或撤销；「一份文档怎么存」补表关系、对象树、增删改查与保存时序图
  - 2026-12-14 | v0.11.1 区分文档本体与库中状态：身份字段写入版本根对象，版本自身即完整文档；补自建 DSL 的约束
  - 2026-12-14 | v0.11.0 存储重订（人类确认）：真理层（sdoc_doc、内容寻址的 sdoc_object、sdoc_version、sdoc_doc_user）与可重建的投影层（快照、节点、字段索引、关系、Neo4j）分离；PG 为真理源与读写主库，Neo4j 为关系投影；去掉 ltree；新增知识点与知识关联（about、mentions、binds_entity，文字锚点按 W3C Web Annotation）；包含环与深度改在 PG 判定；内置文档不设所有者
  - 2026-12-14 | v0.10.0 内置文档改为 Markdown（resources/sdoc/builtin/，前端导出脚本生成），启动时加载入库；示例仍不入库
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
| `DocHead` | 文档身份、归属与当前版本指针（实体，`sdoc_doc`） |
| `DocObject` | 内容寻址的不可变版本对象（`sdoc_object`） |
| `DocVersion` | 一次保存（`sdoc_version`），指向根对象 |
| `DocUserState` | 每人状态：收藏、收集箱、最近打开（`sdoc_doc_user`） |
| `DocSnapshot`、`DocNode`、`DocLink`、`DocFieldIndex` | 投影：当前快照、节点（文档与单元）、关系、字段索引 |
| `DocProposal` | 提案（`sdoc_proposal`） |
| `DocHeadRepository`、`DocObjectRepository`、`DocVersionRepository`、`DocUserStateRepository`、`DocSnapshotRepository`、`DocNodeRepository`、`DocLinkRepository`、`DocFieldIndexRepository`、`DocProposalRepository` | 数据访问 |
| `DocEngine`、`DefaultDocEngine` | 对外接口与实现：创建、保存版本、读取、提案 |
| `DocObjectWriter` | 文档 JSON → 对象树：按版本对象规则拆分，超过 5 个子项分段，规范化（RFC 8785）后计算哈希，只写入新对象 |
| `DocAssembler` | 对象树 → 文档 JSON：按版本拼装；版本比较时跳过哈希相同的子树 |
| `DocValidator` | 结构校验（JSON Schema）、ID 唯一、对象大小上限、类型字段校验 |
| `DocLinkExtractor` | 从文档 JSON 抽取当前关系，判定包含环与逻辑深度 ≤ 5 |
| `DocProjector`（快照、节点、字段、关系各一个实现） | 同步投影；记录投影进度，按投影逻辑版本重建 |
| `DocTypeRegistry` | 读取并缓存类型文档的字段定义，类型变更时失效 |
| `DocFieldQueryBuilder` | 把视图的筛选、排序、分组定义翻译为参数化 SQL |
| `DocGraphProjector`、`DocGraphQuery` | 消费 outbox 的 Neo4j 投影与图查询（组合树、影响分析、反向链接、知识关联、素材使用） |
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

真理层与投影层分开：真理层只存「发生过什么」——文档的身份与归属、不可变的版本内容、每人状态，表结构一经确定不再改；能被查询、筛选、排序、检索、画图的一切（当前快照、节点、字段、关系、全文、向量、图）都是从版本算出的投影，可整表重建。加查询能力、改索引、换搜索引擎都只动投影层，不迁移真理数据。

| 存储 | 存什么 | 读写方式 |
|---|---|---|
| PostgreSQL 真理层 | 文档身份与归属、内容寻址的版本对象、版本、每人状态；业务事实（提案、视频生成、分享、导入任务） | 保存、版本、冲突判定、鉴权、备份 |
| PostgreSQL 投影层 | 当前快照、节点（文档与单元）、字段索引、关系 | 读取当前版本只读一行快照；列表、筛选、排序、全文检索只查小行 |
| Neo4j（投影） | 各文档当前版本的关系图：组合、引用、派生、关于与提及、放置、素材与组件使用、知识库实体绑定 | 组合树、影响分析、知识关联、学习路径、十二面体、派生追溯；与知识库事实图在同一个库中相连 |

第一性原理：

| 原则 | 推论 |
|---|---|
| 文档的事实是「某时刻它是什么样」，并且不可改 | 版本不可变、只追加；真理是版本链，不是「当前状态」 |
| 当前状态、索引、统计、图都能从版本算出 | 它们是投影，可丢弃、可重建、可换实现，不会有两个真理源 |
| 查询需求一直变，事实的形状很少变 | 底层表只为写入与不变量设计；查询结构放投影层按需演进 |
| 版本内容大、改动小，且在版本、文档之间复用（模板、克隆、内置更新） | 按内容寻址、结构共享，对象全库共用 |
| 每人状态（收藏、最近）不是文档的事实 | 单独存，不进版本 |

业界参照：Git（内容寻址对象 + 引用指针）；事件溯源与 CQRS（不可变事实 + 可重建读模型）；Salesforce 多租户元数据架构（通用存储 + 强类型索引透视表 `MT_Indexes`，见 [Platform Multitenant Architecture](https://architect.salesforce.com/fundamentals/platform-multitenant-architecture)）；Notion 块模型（见 [The data model behind Notion](https://www.notion.com/blog/data-model-behind-notion)）。

### 为什么不以 Neo4j 为读写主库

项目部署的是 Neo4j 社区版（`docker-compose.yml`：`neo4j:2026.05.0-community`，带 GDS 插件）。

| 维度 | PostgreSQL 为主、Neo4j 投影 | 完全用 Neo4j 读写 |
|---|---|---|
| 整份文档与 JSON | JSONB：可存、可按键查、可建 GIN 索引 | 属性只能是标量或标量数组，内容层、视图层只能存成字符串 |
| 版本与冲突 | 事务 + 唯一约束直接保证版本号、幂等键不重复 | 有 ACID 事务；社区版只有属性唯一约束，没有存在性、类型与键约束（[Cypher Manual](https://neo4j.com/docs/cypher-manual/current/introduction/cypher-neo4j/)） |
| 鉴权 | 项目统一的组织、工作区、所有者过滤与软删除约定 | 社区版没有基于角色的权限，所有数据库用户都有完全权限（同上） |
| 备份与高可用 | 已有备份恢复 | 社区版没有在线备份、集群与故障转移（[Operations Manual](https://neo4j.com/docs/operations-manual/current/introduction/)） |
| 多库 | 不受限 | 社区版只有 system 与一个用户库 |
| 项目惯例 | Flyway、JPA、`SpecificationBuilder`、`PageResult`、审计字段全套现成 | 只有知识库投影与示例 |
| 多跳关系、路径、图算法 | 递归 CTE，深度一大就慢、难写 | 原生擅长，GDS 提供图算法 |

文档主体是带版本、要鉴权、要备份的整份 JSON，放 PG；Neo4j 承担多跳关系与图算法，作为可重建的投影，社区版的限制对投影不构成风险。这与知识库现有做法一致（[NexusKB 技术方案](../framework/engine/data-knowledge/nexus-knowledge-tech.md)：PG 真理 + outbox + 投影检查点，不提供直接图 CRUD）。

### PostgreSQL 与 Neo4j 如何协作

```text
写：saveSdocVersion ──→ PG 事务（版本 + 同步投影 + outbox 一行）──提交──→ 投影任务读 outbox
                                                                        └─→ Neo4j 按关系 uid MERGE 节点与边（幂等），记投影进度
读：图问题 ──→ Neo4j 返回文档 uid、单元键与路径 ──→ PG 按 uid 取节点行并鉴权 ──→ 返回
    其余问题 ──→ 直接查 PG
```

- Neo4j 里没有 PG 推不出的数据，可清空后按 `sdoc_link` 全量重放。
- 图是最终一致（通常秒级以内）；需要强一致的判断（保存时的包含环与深度、权限）都在 PG 完成。
- 图节点只带用于预过滤的 `visibility`、`workspaceId`，结果回 PG 按当前用户鉴权；无权的文档显示失效占位。
- Neo4j 不可用只影响图类功能，打开、编辑、保存不受影响。

| 问题 | 用 |
|---|---|
| 读一份文档、列表、按字段筛选排序、标签、最近、收藏；一层反查（谁包含我、谁用了这个素材） | PG |
| 组合树全展开；改组件、模板、类型前的影响分析；知识关联与学习路径；十二面体；派生追溯；经知识库实体找相关文档 | Neo4j |

## 一份文档怎么存

以一份 3 页的「演示」为例（示意），说明它落在哪些表、版本对象长什么样，以及增删改查各自读写什么。表的完整定义见下一节「表结构」。

### 表之间的关系

```mermaid
erDiagram
    sdoc_doc ||--o{ sdoc_version : "版本链"
    sdoc_doc ||--o| sdoc_version : "head_version_id 当前版本"
    sdoc_version }o--|| sdoc_object : "root_hash 根对象"
    sdoc_object ||--o{ sdoc_object : "children 子对象（≤5）"
    sdoc_doc ||--o{ sdoc_doc_user : "每人状态"
    sdoc_doc ||--o| sdoc_snapshot : "当前快照"
    sdoc_doc ||--o{ sdoc_node : "文档行 + 单元行"
    sdoc_node ||--o{ sdoc_field_index : "可检索字段"
    sdoc_doc ||--o{ sdoc_link : "当前关系"
    sdoc_doc ||--o{ sdoc_projection_state : "投影进度"
    sdoc_doc ||--o{ sdoc_outbox : "异步投影队列"

    sdoc_doc {
        uuid uid "身份"
        string short_code "身份"
        string kind "身份"
        bigint type_id "身份"
        bigint head_version_id "库中状态"
        string visibility "库中状态"
        string status "库中状态"
        bigint owner_id "库中状态"
    }
    sdoc_object {
        bytea hash "SHA-256"
        string kind "doc/meta/content/unit/page/segment…"
        jsonb body "本对象数据"
        bytea_array children "子对象哈希"
    }
    sdoc_version {
        int version_no
        bytea root_hash
        jsonb command_batch
        string source
    }
```

左半边（`sdoc_doc`、`sdoc_version`、`sdoc_object`、`sdoc_doc_user`）是真理层；右半边（快照、节点、字段索引、关系、投影进度、outbox）是投影层，可整表重建；Neo4j 由 outbox 异步投影。

### 一个版本的对象树

一份 3 页的演示（内容层 7 个单元，示意）第 1 版：

```mermaid
flowchart TB
    V1["sdoc_version v1<br/>root_hash = a1"] --> DOC
    DOC["doc a1<br/>{schemaVersion, uid, shortCode, kind, typeName}"]
    DOC --> META["meta m1<br/>title、summary、tags、views、meta"]
    DOC --> CONTENT["content c1<br/>{root}"]
    DOC --> LAYOUTS["layouts l1"]
    CONTENT --> S1["segment"]
    CONTENT --> S2["segment"]
    S1 --> U1["unit 根 section"] & U2["unit pdf"] & U3["unit 第 1 页 section"] & U4["unit 讲稿 1"] & U5["unit 第 2 页 section"]
    S2 --> U6["unit 讲稿 2"] & U7["unit 第 3 页 section"] & REL["relations"]
    LAYOUTS --> VIEW["view paged<br/>{key, design, tracks}"]
    VIEW --> P1["page 1"] & P2["page 2"] & P3["page 3"]
```

改第 2 页讲稿后保存第 2 版，只新写 4 个对象（新的 `unit 讲稿 2'`、它所在的分段 `segment s2'`、`content c2`、`doc a2`），`meta`、另一个分段、视图层与三页原样共用（`s2'` 中其余子对象也是共用的，图中省略）：

```mermaid
flowchart LR
    V1["v1 → a1"] --> A1["doc a1"]
    V2["v2 → a2"] --> A2["doc a2"]
    A1 --> M["meta m1"]
    A2 --> M
    A1 --> C1["content c1"] --> S1["segment s1"] & S2["segment s2"]
    A2 --> C2["content c2"] --> S1
    C2 --> S2b["segment s2'"] --> U6b["unit 讲稿 2'"]
    A1 --> L["layouts l1"]
    A2 --> L
    S2 --> U6["unit 讲稿 2"]
```

同一时刻，投影层是这样的：`sdoc_snapshot` 一行（第 2 版整份 JSON）；`sdoc_node` 8 行（文档行 1 + 单元行 7，单元行随单元投影上线后写入）；`sdoc_link` 若干行（该文档的 `contains`、`uses` 素材、`binds` 页内节点到单元等）；`sdoc_projection_state` 每个投影器一行，记录已投影到第 2 版。

### 增删改查

| 操作 | 接口 | 读写什么 | 同步 / 异步 |
|---|---|---|---|
| 新建 | `createSdocDocs` | 插 `sdoc_doc`；拆对象写 `sdoc_object`（只插新对象）；写 `sdoc_version` v1；移动 `head_version_id`；写快照、节点、关系、投影进度；写 outbox | 一个事务；Neo4j 异步 |
| 读当前版本 | `sdocDoc(ref)` | `sdoc_doc` 鉴权 → `sdoc_snapshot` 一行；记本人 `sdoc_doc_user.last_opened_time` | 同步 |
| 读历史版本 | `sdocVersion(uid, versionNo)` | `sdoc_version` 取 `root_hash` → 递归 CTE 沿 `children` 取对象 → 拼装 | 同步 |
| 列表、筛选 | `sdocDocs(section)` | `sdoc_node` 文档行（+ `sdoc_doc_user`、`sdoc_field_index`），不读快照 | 同步 |
| 组合树、知识关联 | `sdocComposition`、`sdocKnowledge` | Neo4j 返回 uid 与路径 → 回 `sdoc_node` 取标题并鉴权 | 读投影 |
| 修改 | `saveSdocVersion` | 锁 `sdoc_doc`，校验基线版本号与内容 → 只插新对象 → 写新版本 → 移动 `head_version_id` → 重写快照、本文档节点行与关系、投影进度 → 写 outbox；旧版本与对象不动 | 一个事务；Neo4j 异步 |
| 收藏、收集箱 | `setSdocDocUserState` | 只写 `sdoc_doc_user`，不产生版本 | 同步 |
| 移入垃圾箱、恢复 | `trashSdocDocs`、`restoreSdocDocs` | 改 `sdoc_doc.status` 与节点行冗余列，不产生版本 | 同步 |
| 彻底删除 | `deleteSdocDocs` | `sdoc_doc` 软删除；删除本文档投影行；写 outbox（删除图节点）；版本与对象保留，未被引用的对象由回收任务清理 | 同步；Neo4j 异步 |

### 保存的时序

```mermaid
sequenceDiagram
    participant FE as 前端
    participant API as GraphQL（sdoc.doc）
    participant PG as PostgreSQL
    participant JOB as 投影任务
    participant NEO as Neo4j
    FE->>API: saveSdocVersion(uid, baseVersionNo, meta, content, layouts)
    API->>PG: 锁 sdoc_doc，校验基线与内容
    API->>PG: 查已存在对象，只插新对象
    API->>PG: 写 sdoc_version，移动 head_version_id
    API->>PG: 重写快照、节点、关系、投影进度，写 outbox
    PG-->>API: 提交
    API-->>FE: 新版本号
    JOB->>PG: 领取 outbox
    JOB->>NEO: 按文档整体替换节点与边
    JOB->>PG: 标记完成，更新投影进度
```

## 表结构

v700-v799 为智能文档与文档引擎号段（见[架构约束](../../reference/dev/architecture-constraints.md#数据库迁移版本号规划)）。迁移放 aaf-api `db/migration/`，首个文件为 `v700__sdoc_schema.sql`，一次建齐真理层与投影层的全部表；提案、视频生成、分享、导入等业务事实表随各自故事在本号段内新增。引擎表与智能文档业务表统一使用 `sdoc_` 前缀。审计与软删除列同项目约定（`version`、`create_by`、`create_by_type`、`create_time`、`update_by`、`update_by_type`、`update_time`、`delete_time`、`deleted`），下文省略。

### 标识

只有需要在库外被引用的对象才有两套标识；表间关联一律用内部 BIGINT `id`。

| 表 | 内部 `id` | 对外标识 | 说明 |
|---|---|---|---|
| `sdoc_doc` | ✓ | `uid`（UUIDv7）与 `short_code` | 文档 JSON、指令、前端、GraphQL、URL、Neo4j 都按 uid 引用 |
| 单元、视图、页、图层、页内节点 | — | 文档内 ID（新建为 UUIDv7） | 只存在于版本对象与投影中，在文档内唯一 |
| `sdoc_object` | — | 内容哈希 | 仅内部使用 |
| `sdoc_link` | ✓ | `uid` | 前端 `Relation.id`（UUIDv7），`relation.update` / `relation.remove` 按它引用；从内容中抽取的关系（`contains`、`uses` 等）由引擎按「类型 + 起点 + 终点」派生名字型 UUID，同一关系在任何环境、任何版本中都相同 |
| `sdoc_proposal`、`sdoc_export`、`sdoc_import` | ✓ | `uid`（UUIDv7） | 经 GraphQL 对外暴露，不可枚举 |
| `sdoc_share` | ✓ | `slug` | 分享凭证 |
| `sdoc_version` | ✓ | 无 | 对外以「文档 uid + 版本号」定位 |

- 采用 UUIDv7 的原因：指令在前端执行，新建对象在保存前就需要 ID（含离线编辑与助理提案）；浏览器无法可靠分配雪花 ID 的机器号；64 位整数在 JavaScript 中超过 2⁵³ 会丢精度；内置模板、示例与导入导出要求 ID 跨环境稳定；对外 ID 不可枚举。前后端都需要 UUIDv7 实现。
- 短码：用户文档 8 位 base62 随机码，新建时由服务端生成，唯一索引防重、冲突重试，生成后不变，删除后不回收；短码只用于定位，不授予权限。内置文档用固定的英文名称作短码，各环境一致，规则见 [数字座舱 · 短码](cockpit.md#短码)。
- 可读编号（如题目编号）属应用层，由类型字段按类型或工作区递增，不进引擎。

### 真理层

#### 文档 sdoc_doc

文档的身份、归属与当前指针，不冗余版本里的内容（标题、标签等在投影层）。

`sdoc_doc` 是「头」的登记表：头是节点的角色，不是另一种实体（见 [领域模型 · 知识与内容](domain-model.md#知识与内容)）。文档的 uid 就是其根节点的 uid，节点与文档共用同一个 uid 空间；某个 uid 在本表有一行，它就是一份文档。任何单元都能直接按「文档 uid + 单元 ID」被引用、嵌入或作视角的根，不必登记；需要独立的版本、所有者、权限时，经指令 `doc.extract` 提升为头，`doc.inline` 撤销（见 [文档引擎 · 拆为子文档与并入父文档](document-engine.md#拆为子文档与并入父文档)）。不让每个节点都自带头：那样一次保存不再是文档级的原子版本，打开文档要逐节点鉴权，绝大多数节点的头信息也永远用不上。

```sql
CREATE TABLE sdoc_doc (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    uid UUID NOT NULL,                        -- UUIDv7，对外标识
    short_code VARCHAR(32) NOT NULL,          -- 用户文档 8 位 base62；内置文档用固定英文名
    kind VARCHAR(16) NOT NULL,                -- 种类，创建后不变；由种类注册表校验，不加 CHECK
    type_id BIGINT REFERENCES sdoc_doc(id),   -- 业务类型（类型文档），创建后不变
    derived_from_id BIGINT REFERENCES sdoc_doc(id), -- 克隆、套用模板、另存为的来源
    head_version_id BIGINT,                   -- 当前版本
    builtin BOOLEAN NOT NULL DEFAULT FALSE,   -- 内置文档：随 aaf-api 发布，只读
    builtin_revision INTEGER,                 -- 内置文档 Markdown 的 revision
    visibility VARCHAR(16) NOT NULL,          -- SYSTEM（内置，所有人可读）/ PRIVATE / WORKSPACE
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE / TRASHED
    trashed_time TIMESTAMP(6),
    consumer_key VARCHAR(64), consumer_ref VARCHAR(64), -- 使用方：sdoc.user、aigc.project-object 等，见「接口」
    org_id BIGINT, workspace_id BIGINT, owner_id BIGINT, -- 内置文档为空
    CONSTRAINT uk_sdoc_doc_uid UNIQUE (uid),
    CONSTRAINT ck_sdoc_doc_owner CHECK (builtin OR owner_id IS NOT NULL)
);
CREATE UNIQUE INDEX uk_sdoc_doc_short_code ON sdoc_doc (short_code) WHERE deleted = FALSE;
CREATE UNIQUE INDEX uk_sdoc_doc_consumer ON sdoc_doc (consumer_key, consumer_ref)
    WHERE deleted = FALSE AND consumer_ref IS NOT NULL;
```

内置文档不设所有者，也不新建系统用户：挂到 admin 会因 id 各环境不同、账号可改名禁用、所有者身份带来编辑权而与只读矛盾；不可登录的系统用户是假身份，登录、用户列表、角色分配、删除保护都要开例外。归属留空、`builtin = TRUE`、`visibility = SYSTEM` 由数据本身表达「属于平台」，读取规则为「`visibility = SYSTEM` 或本人有权」，写入一律拒绝；与 AI Role 分类的 `VISIBILITY_SYSTEM` 一致。以后要管理员在界面中维护内置文档，加权限码（如 `sdoc:builtin:update`），不改所有者。

#### 对象 sdoc_object

不可变，按内容哈希寻址，全库共用。

```sql
CREATE TABLE sdoc_object (
    hash BYTEA PRIMARY KEY,                   -- SHA-256 原始 32 字节；内容为规范化 JSON（RFC 8785）的 kind、body、children
    kind VARCHAR(16) NOT NULL,                -- doc / meta / content / unit / relations / json / layouts / view / page / segment
    body JSONB NOT NULL,                      -- 本对象自身的数据，不含子对象
    children BYTEA[] NOT NULL DEFAULT '{}',   -- 有序子对象哈希
    create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT ck_sdoc_object_hash CHECK (octet_length(hash) = 32),
    CONSTRAINT ck_sdoc_object_fanout CHECK (cardinality(children) <= 5)
);
```

写入前一次 `SELECT hash FROM sdoc_object WHERE hash = ANY(:hashes)` 找出已存在的对象，只插入新对象，`ON CONFLICT (hash) DO NOTHING` 兜底并发。对象不删除；不可达对象由后台按版本可达性回收（被硬链接固定、被分享或视频生成引用的版本不回收）。

#### 版本 sdoc_version

```sql
CREATE TABLE sdoc_version (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id) ON DELETE RESTRICT,
    version_no INTEGER NOT NULL,
    parent_version_id BIGINT REFERENCES sdoc_version(id),
    root_hash BYTEA NOT NULL REFERENCES sdoc_object(hash),
    schema_version VARCHAR(8) NOT NULL,       -- 文档 JSON 的格式版本
    command_batch JSONB,                      -- 自上一版本以来的指令批；源码保存、内置入库为空
    source VARCHAR(16) NOT NULL,              -- EDIT / SOURCE / IMPORT / TEMPLATE / BUILTIN / PROPOSAL
    proposal_id BIGINT,                       -- 外键见提案表
    idempotency_key VARCHAR(100),
    author_type VARCHAR(16) NOT NULL,         -- USER / ASSISTANT / SYSTEM
    author_id BIGINT,
    create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_sdoc_version_no UNIQUE (doc_id, version_no),
    CONSTRAINT uk_sdoc_version_idem UNIQUE (doc_id, idempotency_key)
);
ALTER TABLE sdoc_doc ADD CONSTRAINT fk_sdoc_doc_head FOREIGN KEY (head_version_id) REFERENCES sdoc_version(id);
```

#### 每人状态 sdoc_doc_user

```sql
CREATE TABLE sdoc_doc_user (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id),
    user_id BIGINT NOT NULL,
    favorite BOOLEAN NOT NULL DEFAULT FALSE,
    in_inbox BOOLEAN NOT NULL DEFAULT FALSE,
    last_opened_time TIMESTAMP(6),            -- 「最近」按它排序
    CONSTRAINT uk_sdoc_doc_user UNIQUE (doc_id, user_id)
);
CREATE INDEX idx_sdoc_doc_user_recent ON sdoc_doc_user (user_id, last_opened_time DESC);
```

### 版本对象

#### 文档本体与库中状态

一份文档分两部分：**文档本体**是文档自己的事实，随版本保存，任何一个版本单独拿出来就是一份完整文档，可被 Magic 声明式形态（以后的文本 DSL）、JSON、Markdown 完整表达并原样还原；**库中状态**是文档在这个系统里的处境（谁的、谁能看、在不在垃圾箱、当前是哪一版、从哪发布），不属于文档内容，不进版本，也不进 DSL。导出再导入到另一个系统时，本体不变，库中状态由新系统重新赋予。

| 字段 | 归属 | 在哪 |
|---|---|---|
| `uid`、`shortCode`、`kind`、`typeName` | 本体：身份，创建后不变 | 版本根对象 `doc`；`sdoc_doc` 同名列是它的索引副本，写入时校验一致 |
| `title`、`summary`、`icon`、`tags`、`views`、`defaultView`、`contains`、`meta`（`fields`、`purpose`、`spacetime`、来源 `template`、`derivedFrom` 等） | 本体：元数据 | 版本对象 `meta` |
| 内容层、视图层 | 本体 | 版本对象 `content` / `json`、`layouts` |
| 关系（含 `derived_from`、`about`、`mentions`） | 本体 | 内容层 `relations`、元数据 |
| `head_version_id`、版本号与版本链 | 库中状态：历史 | `sdoc_doc`、`sdoc_version` |
| `org_id`、`workspace_id`、`owner_id`、`visibility` | 库中状态：归属与可见范围 | `sdoc_doc` |
| `status`、`trashed_time`、软删除 | 库中状态：生命周期 | `sdoc_doc` |
| `builtin`、`builtin_revision` | 库中状态：发布渠道（Markdown 文件的 `revision` 是文件的元数据，不是文档内容） | `sdoc_doc` |
| `consumer_key`、`consumer_ref` | 库中状态：使用方 | `sdoc_doc` |
| 审计列、收藏、收集箱、最近打开 | 库中状态 | `sdoc_doc`、`sdoc_doc_user` |

`sdoc_doc.derived_from_id` 同样是本体中来源关系的索引副本。

对以后自建 DSL 的约束：

- DSL 是文档模型的一种文本表示，与 JSON、Markdown 并列；库里存的是模型（版本对象），不存 DSL 文本。只要 DSL 与模型能无损互转，存储无需任何改动。
- 互转是规范化的：模型 → DSL 按固定格式输出（如 gofmt），DSL → 模型 → DSL 结果稳定。DSL 中不设自由注释，需要保留的说明写进文档本身（如元数据或内容单元），否则会在往返中丢失。
- 根对象的 `schemaVersion` 标识模型版本；DSL 文本头声明它对应的模型版本，升级时按版本迁移。
- 内置文档的 Markdown 是这种表示的第一个实现：文件头为身份与元数据，代码块为内容层与视图层。

#### 对象拆分

一个版本的根对象 `doc` 的子对象依次为 `meta`、`content`、`layouts`（无视图层时省略）：

| 对象 | body | 子对象 |
|---|---|---|
| `doc` | `{ schemaVersion, uid, shortCode, kind, typeName }`：文档身份 | `meta`、`content`、`layouts` |
| `meta` | `title`、`summary`、`icon`、`tags`、`views`、`defaultView`、`contains`、`meta`（含 `fields`、`purpose`、`spacetime`） | 无 |
| `content`（单元表形态） | 内容层去掉 `units`、`relations` 后的其余键（通常只有 `root`） | 单元对象（按单元树先序；未挂在树上的单元按原顺序排在其后），最后一个为 `relations` |
| `unit` | 单元 JSON：`id`、`semantic`、`data`、`fields`、`spacetime`、`children`、`slot` | 无 |
| `json` | 其他形态的内容层整份 JSON（组件、模块、视图、类型、应用等定义） | 无 |
| `layouts` | `{}` | 每个视图键一个 `view`（按视图键排序） |
| `view`（分页） | `{ key, data }`，`data` 为去掉 `pages` 的视图数据（`design`、`tracks` 等） | 页对象 |
| `page` | 一页：背景、时长、转场、图层与节点 | 无 |
| `view`（其他视图） | `{ key, data }`，`data` 为整份视图数据 | 无 |
| `segment` | `{}` | 至多 5 个子对象 |

- 5+1 是底层结构：子项超过 5 个时切成 5 叉树，中间层为 `segment` 对象，对接口、投影与前端不可见。当前按位置每 5 个一段：修改一项只影响一条分段路径，但在中间插入或删除一项会使其后的分段全部重写（约 N/5 个小对象）。要让插入、删除也只影响局部，改为按内容决定切分点（Prolly Tree 的做法）；切分算法只影响新版本生成哪些对象，旧版本的对象与根哈希不变，以后更换不需要迁移数据。
- 改一页只写新的 `page`、它到根路径上的 `segment`、`view`、`layouts`、`doc`，其余对象复用；改一个单元同理。套用模板、克隆、内置文档追加版本时，没变的单元与页直接共用已有对象。
- 单个对象 body 上限 1 MB，超出拒绝保存；素材一律以引用保存。
- 读取历史版本：从 `root_hash` 出发，递归 CTE 沿 `children` 取出对象，由 `DocAssembler` 拼成文档 JSON；比较两个版本时哈希相同的子树直接跳过。

5+1 拆分的性能（以 100 页、200 个单元的演示为例，对象约 300 个、分段约 75 个）：

| 操作 | 量级 |
|---|---|
| 打开当前版本 | 读 `sdoc_snapshot` 一行，不走哈希树 |
| 列表、筛选 | 只查投影层小行，与哈希树无关 |
| 改一页后保存 | 新写约 7 个小对象（页 + log₅100 ≈ 3 层分段 + 视图、视图层、文档根），几 KB；整份快照每次几百 KB |
| 计算哈希 | 约 300 个对象规范化 + SHA-256，几百 KB 数据，毫秒到十几毫秒；改为按指令批保存后只算改动对象 |
| 判断对象是否已存在 | 一次按主键的 `= ANY` 查询，毫秒级 |
| 读历史版本 | 递归 CTE 取约 375 行并拼装，几十毫秒；历史读取少，可按版本缓存 |

5 叉只增加树的深度（1 万个子项也只有 6 层），分段对象只是至多 5 个哈希的小行，数量约为子项数的四分之一。拆分的成本集中在保存时计算哈希与读历史版本，都不在打开与浏览的热路径上。

### 投影层

全部可从真理层重建。同步投影在保存版本的同一事务内写（保存后立即可查）；异步投影经 outbox。`sdoc_projection_state` 记录每份文档各投影器处理到的版本与投影逻辑版本，投影逻辑升级时按文档重建。

| 投影 | 方式 | 用途 |
|---|---|---|
| `sdoc_snapshot` | 同步 | 当前版本整份文档 |
| `sdoc_node` | 同步 | 文档与单元的当前状态：列表、按类型与语义查询、全文检索、时空 |
| `sdoc_field_index` | 同步 | 声明可检索字段的范围、排序、引用查询 |
| `sdoc_link` | 同步 | 当前关系；Neo4j 投影的来源 |
| Neo4j 关系图 | 异步 | 见 [Neo4j 图模型](#neo4j-图模型) |
| 向量 | 异步，后续 | 语义检索，沿用知识库向量管道 |

#### 当前快照 sdoc_snapshot

```sql
CREATE TABLE sdoc_snapshot (
    doc_id BIGINT PRIMARY KEY REFERENCES sdoc_doc(id) ON DELETE CASCADE,
    version_id BIGINT NOT NULL REFERENCES sdoc_version(id),
    doc JSONB NOT NULL                        -- 拼装好的整份文档：元数据、内容层、视图层
);
```

#### 节点 sdoc_node

文档根与单元各一行（`unit_key` 为空串表示文档本身）。「存储上一切都是节点」在这里落地：节点是查询的统一对象，文档与单元用同一套列、同一条查询路径。视图、页、图层不进节点表，「某单元出现在哪些页」由关系 `binds` 回答。

```sql
CREATE TABLE sdoc_node (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id) ON DELETE CASCADE,
    unit_key VARCHAR(64) NOT NULL DEFAULT '', -- 单元 ID；文档本身为空串
    version_id BIGINT NOT NULL,
    kind VARCHAR(16) NOT NULL,                -- 文档行为文档种类；单元行为 unit
    type_id BIGINT,                           -- 文档行：业务类型
    semantic VARCHAR(48),                     -- 单元行：语义类型
    def_key VARCHAR(128),                     -- 定义文档的键：组件键、模块键、视图种类键、应用键、插件键
    parent_key VARCHAR(64),
    sort_key VARCHAR(64),                     -- 单元在单元树先序中的位置
    depth SMALLINT NOT NULL DEFAULT 0,
    title VARCHAR(500), summary VARCHAR(2000), icon VARCHAR(64),
    tags VARCHAR(64)[] NOT NULL DEFAULT '{}',
    text TEXT,                                -- 纯文本，含文本类字段值
    tsv TSVECTOR,                             -- 全文检索；中文分词沿用知识库方案（developer 核实）
    fields JSONB NOT NULL DEFAULT '{}',       -- 全部字段值（小），GIN 做精确匹配
    valid_time TSTZRANGE,                     -- 内在时空：世界时间
    geo_lat DOUBLE PRECISION, geo_lon DOUBLE PRECISION, geo_alt DOUBLE PRECISION,
    visibility VARCHAR(16) NOT NULL, status VARCHAR(16) NOT NULL, builtin BOOLEAN NOT NULL, -- 冗余自 sdoc_doc
    org_id BIGINT, workspace_id BIGINT, owner_id BIGINT,
    update_time TIMESTAMP(6) NOT NULL,        -- 版本时间
    CONSTRAINT uk_sdoc_node UNIQUE (doc_id, unit_key)
);
CREATE INDEX idx_sdoc_node_owner ON sdoc_node (owner_id, status, update_time DESC) WHERE unit_key = '';
CREATE INDEX idx_sdoc_node_workspace ON sdoc_node (workspace_id, kind, update_time DESC) WHERE unit_key = '';
CREATE INDEX idx_sdoc_node_type ON sdoc_node (type_id, update_time DESC) WHERE unit_key = '';
CREATE UNIQUE INDEX uk_sdoc_node_def ON sdoc_node (type_id, def_key) WHERE def_key IS NOT NULL AND status = 'ACTIVE';
CREATE INDEX idx_sdoc_node_semantic ON sdoc_node (semantic) WHERE unit_key <> '';
CREATE INDEX idx_sdoc_node_tags ON sdoc_node USING GIN (tags);
CREATE INDEX idx_sdoc_node_fields ON sdoc_node USING GIN (fields jsonb_path_ops);
CREATE INDEX idx_sdoc_node_tsv ON sdoc_node USING GIN (tsv);
CREATE INDEX idx_sdoc_node_valid_time ON sdoc_node USING GIST (valid_time) WHERE valid_time IS NOT NULL;
CREATE INDEX idx_sdoc_node_geo ON sdoc_node (geo_lat, geo_lon) WHERE geo_lat IS NOT NULL;
```

#### 关系 sdoc_link

当前版本的关系，保存时按文档重算；历史关系在版本对象里。

```sql
CREATE TABLE sdoc_link (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    uid UUID NOT NULL,                        -- 前端 Relation.id；从内容中抽取的关系（contains、uses 等）由引擎按内容派生稳定 uid
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id) ON DELETE CASCADE, -- 关系所在文档
    link_type VARCHAR(32) NOT NULL,           -- 见下表，开放注册
    relates_type VARCHAR(48),                 -- relates 时的业务关系类型：讲解、配图、先后、链接、自定义
    from_unit VARCHAR(64) NOT NULL DEFAULT '',
    to_doc_uid UUID,                          -- 终点为文档（或文档中的单元）
    to_unit VARCHAR(64),
    target_source VARCHAR(32), target_id VARCHAR(255), -- 终点为外部对象：素材 sys.file 等、知识库实体 kb.entity、组件键 sdoc.widget
    sort_key VARCHAR(64),
    mode VARCHAR(8),                          -- HARD / SOFT（contains、refers）
    pinned_version_no INTEGER,
    view_key VARCHAR(48),                     -- 引用指定的视图
    props JSONB NOT NULL DEFAULT '{}',        -- 文字锚点、放置的位姿与锚点、置信度与来源等
    workspace_id BIGINT,
    CONSTRAINT uk_sdoc_link UNIQUE (doc_id, uid)
);
CREATE INDEX idx_sdoc_link_doc ON sdoc_link (doc_id, link_type, sort_key);
CREATE INDEX idx_sdoc_link_to_doc ON sdoc_link (to_doc_uid, link_type) WHERE to_doc_uid IS NOT NULL;
CREATE INDEX idx_sdoc_link_target ON sdoc_link (target_source, target_id) WHERE target_id IS NOT NULL;
```

| `link_type` | 起点 → 终点 | 来源 |
|---|---|---|
| `contains` | 文档 → 子文档 | 元数据 `contains`（有序，`sort_key`） |
| `refers` | 单元 → 文档或单元 | `doc-ref` 单元、视口节点的引用 |
| `derived_from` | 文档或单元 → 来源 | 克隆、套用模板、知识抽取 |
| `about` | 单元或文档 → 知识点 | 内容关系：这部分内容的主题是该知识点 |
| `mentions` | 单元（可带文字锚点）→ 知识点或知识库实体 | 内容关系：提到了该概念，但不一定以它为主题 |
| `binds_entity` | 知识点 → 知识库实体 | 知识点元数据 |
| `relates` | 单元 ↔ 单元、文档 ↔ 文档 | 内容关系，业务类型见 `relates_type` |
| `uses` | 单元或视图 → 素材 | 单元 `data`、视图背景与节点中的 `AssetRef` |
| `uses_widget` | 文档 → 组件键 | 视图层用到的组件，供影响分析 |
| `placed_in` | 空间 → 文档或单元 | 空间文档内容中的放置关系，位姿在 `props` |
| `binds` | 视图中的页内节点 → 单元 | 分页视图节点的 `bind`、三维锚点的 `unit`；属于呈现层，不投影到 Neo4j |

#### 投影进度与 outbox

```sql
CREATE TABLE sdoc_projection_state (
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id) ON DELETE CASCADE,
    projector VARCHAR(32) NOT NULL,           -- snapshot / node / field / link / graph / vector
    projector_version INTEGER NOT NULL,       -- 投影逻辑的版本；低于当前值的文档需重建
    version_id BIGINT NOT NULL,
    update_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (doc_id, projector)
);

CREATE TABLE sdoc_outbox (                    -- 异步投影（Neo4j、向量）
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    doc_id BIGINT NOT NULL,
    version_id BIGINT,                        -- 删除文档时为空
    projector VARCHAR(32) NOT NULL,
    event_type VARCHAR(16) NOT NULL,          -- UPSERT / DELETE / REBUILD
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error VARCHAR(1000),
    create_time TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_time TIMESTAMP(6)
);
CREATE INDEX idx_sdoc_outbox_pending ON sdoc_outbox (projector, status, id) WHERE status = 'PENDING';
```

### 动态字段

字段定义存在类型文档内容的 `fields`，字段值存在文档元数据的 `meta.fields` 与单元的 `fields`（与 `data` 并列）；声明 `indexed` 的字段另写一份到字段索引表。读取用版本内容，查询用投影。标准属性（标签、内在时空）有固定位置，不放进 `fields`。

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

- 内容结构与字段是两回事：类型的 `contentSchema` 回答「内容层长什么样」，用于保存时校验结构；`fields` 回答「这份文档或单元是什么、关于什么」，用于筛选、排序、分组、聚合与继承。字段定义同样以 zod 为源头（`.meta()` 标注 `id`、`indexed`）。
- 类型可声明 `baseKind`（实例所属种类，保存时校验实例 `kind` 与之一致）与 `extends`（父类型）；`DocTypeRegistry` 展开继承链并缓存；继承无环、深度 ≤ 5；查询某类型的实例时包含其全部子类型。
- 字段 `id` 是稳定键，数据按它存；`label` 只用于显示。基础数据类型固定为 text、number、time、bool、ref、richtext、list、file。
- 保存前按类型定义校验必填、数据类型、取值范围、引用目标种类；校验规则从字段定义生成，前后端同源。
- 文本类字段值并入节点 `text`，参与全文检索；语义检索沿用知识库向量管道。

```sql
CREATE TABLE sdoc_field_index (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    node_id BIGINT NOT NULL REFERENCES sdoc_node(id) ON DELETE CASCADE,
    type_id BIGINT NOT NULL,                  -- 字段所属类型（展开继承后）
    field_id VARCHAR(32) NOT NULL,
    seq SMALLINT NOT NULL DEFAULT 0,          -- 多值字段的序号
    v_text TEXT, v_num NUMERIC, v_time TIMESTAMPTZ, v_bool BOOLEAN,
    v_ref UUID,                               -- 引用字段指向的文档 uid
    workspace_id BIGINT,                      -- 冗余，供隔离过滤
    CONSTRAINT uk_sdoc_field_index UNIQUE (node_id, field_id, seq)
);
CREATE INDEX idx_sdoc_fi_text ON sdoc_field_index (type_id, field_id, v_text) WHERE v_text IS NOT NULL;
CREATE INDEX idx_sdoc_fi_num  ON sdoc_field_index (type_id, field_id, v_num)  WHERE v_num  IS NOT NULL;
CREATE INDEX idx_sdoc_fi_time ON sdoc_field_index (type_id, field_id, v_time) WHERE v_time IS NOT NULL;
CREATE INDEX idx_sdoc_fi_bool ON sdoc_field_index (type_id, field_id, v_bool) WHERE v_bool IS NOT NULL;
CREATE INDEX idx_sdoc_fi_ref  ON sdoc_field_index (v_ref, field_id)           WHERE v_ref  IS NOT NULL;
```

一行只填一个值列，由字段数据类型决定；未声明 `indexed` 的字段不写索引。查询由视图的筛选、排序、分组定义经 `DocFieldQueryBuilder` 生成：字段只能取自类型定义，值一律参数绑定，每个条件是一次对字段索引的自连接。例如「学科为物理、难度不低于 3、按截止时间排序」：

```sql
SELECT n.doc_id, n.unit_key, n.title, due.v_time
FROM sdoc_node n
JOIN sdoc_field_index s ON s.node_id = n.id AND s.type_id = :type AND s.field_id = 'f_subject' AND s.v_text = :subject
JOIN sdoc_field_index d ON d.node_id = n.id AND d.type_id = :type AND d.field_id = 'f_diff' AND d.v_num >= :minDiff
LEFT JOIN sdoc_field_index due ON due.node_id = n.id AND due.field_id = 'f_due'
WHERE n.type_id = :type AND n.workspace_id = :ws AND n.status = 'ACTIVE'
ORDER BY due.v_time
LIMIT 50;
```

| 字段变更 | 处理 |
|---|---|
| 新增字段 | 修改类型文档（产生新版本），不执行 DDL；已有实例视为空值 |
| 改显示名 | 只改 `label`，数据不动 |
| 开启索引 | 后台任务按投影重建回填索引行 |
| 关闭索引 | 删除该字段的索引行 |
| 改数据类型 | 不原地修改：新建字段 `id`，以指令批转换旧值，完成后旧字段标记废弃 |
| 删除字段 | 先标记废弃并删除索引行，旧值随后续版本移除 |

#### JSONB 查询性能

JSONB 适合「整份存、整份取、按键精确匹配」，不作为跨大量文档筛选排序的主路径：

| 查询 | JSONB 的表现 | 原因 |
|---|---|---|
| 按主键取整份 | 好 | 一次读取，大值经 TOAST 压缩，读取时解压一次 |
| 精确匹配、包含（`@>`、`@?`） | 好 | GIN（`jsonb_path_ops`）支持，百万行毫秒级 |
| 范围、排序 | 差 | GIN 不支持；无索引时逐行解压解析、整表扫描，百万行到秒级，对象越大越慢 |
| 多条件组合 | 不稳定 | PG 不为 JSONB 内的键收集统计信息，选择率按固定估计值 |
| 按字段建表达式索引 | 与普通列一样快 | 每个字段、每个类型都要执行 DDL，违背「新增类型不执行 DDL」 |

因此大对象（版本对象、快照）只按主键读写；筛选、排序放在投影层的小行上：节点的类型化公共列 + 小的 `fields`（GIN 精确匹配），字段索引按数据类型分列（B-tree 范围与排序，统计信息准确）。单一类型实例达千万级且筛选频繁时，再从字段索引派生该类型的宽表或物化视图，属于投影层内部调整。

### 时空

概念见 [领域模型 · 时空](domain-model.md#时空)。两类时空都随版本保存，查询用投影或 Neo4j。

内在时空是所有种类通用的标准属性，文档存 `meta.spacetime`，单元存 `spacetime`，不走类型字段：

```json
{
  "spacetime": {
    "time": { "from": "1919-05-04", "to": "1919-06-28", "precision": "day" },
    "place": { "lat": 39.9087, "lon": 116.3975, "alt": 44, "name": "北京" }
  }
}
```

- `precision` 支持 year、month、day、minute 及「约」（`approx: true`），投影时按精度展开为区间。
- 节点投影写入 `valid_time`（「某时段内」查询）与经纬度列（矩形范围筛选）。需要 PG 侧距离与多边形查询时再引入 PostGIS；距离与「附近」查询先走 Neo4j。

放置是 `link_type = 'placed_in'` 的关系，起点是空间文档，终点是被放置的文档或单元，随空间文档做版本：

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

- 坐标系由空间文档内容中的 `space` 定义（`canvas2d`、`cartesian3d`〔单位、原点、朝向〕或 `geo`）；`rotation` 为四元数。
- 锚点 `anchor.kind` 取 `space`、`geo`、`plane`、`image`、`device`；现实世界锚用于 AR，持久化的是锚的标识与参数，会话内的运行时锚不入库。
- 空间类视图（`space3d`、`ar`、`xr-scene`）的视图数据只存相机、环境、样式等呈现参数，摆放一律读取放置关系。
- 空间文档可按版本导出为 glTF 或 OpenUSD 场景，与视频生成同属「按版本渲染、结果不回写」，接口另行设计。

### 知识点与知识关联

两种「知识」分开存：

| | 知识点文档 | 知识库实体与事实 |
|---|---|---|
| 是什么 | 用户或助理整理出的可复用认识（`kind = knowledge`），如「四冲程」「导数的定义」 | 知识库从资料中抽取的实体、关系与事实（NexusKB） |
| 维护 | 用户编辑，助理以提案修改，有版本 | 抽取管道自动生成，带置信度与来源 |
| 真理源 | PG：与其他文档一样存 `sdoc_doc` + 版本，投影进 `sdoc_node` 与 Neo4j | PG：知识库自己的表，投影进 Neo4j |
| 关联 | 知识点经 `binds_entity` 绑定一个知识库实体 | 不反向写文档 |

- 知识点存 PG，不只存 Neo4j：它是用户内容，需要版本、鉴权、备份与修改记录。
- 知识点之间的关系（先后、包含、对立）写在起点知识点的内容关系里，随其版本保存；知识地图文档包含（`contains`）一组知识点，视图层只存它们在概念图中的摆放。
- 个人掌握程度是每人数据，由学习类业务模块存，不进知识点版本。

文档内容与知识的关联是内容层的独立关系，不在文字里加标记，两种关系类型按 schema.org 的区分（[`about`](https://schema.org/about)：内容的主题；[`mentions`](https://meta.schema.org/mentions)：内容提到了某个概念，但不一定以它为主题）：

| 关系 | 何时用 | 终点 |
|---|---|---|
| `about` | 这一页、这一段整体在讲某个知识点 | 知识点文档 |
| `mentions` | 文中某个词或短语指向一个概念，点开看相关知识 | 知识点文档，或直接指向知识库实体（`target_source = kb.entity`），不必先建知识点 |

```json
{
  "id": "0193f…a01",
  "type": "mentions",
  "from": { "unit": "p3-text", "anchor": { "start": 12, "end": 18, "exact": "四冲程循环", "prefix": "内燃机的", "suffix": "包括进气" } },
  "to": { "entity": { "source": "kb.entity", "id": "实体稳定键" } },
  "props": { "source": "assistant", "confidence": 0.86 }
}
```

- 文字锚点按 W3C Web Annotation 的做法同时记位置（`start`、`end`）与引文（`exact`、`prefix`、`suffix`），即 TextPositionSelector 与 TextQuoteSelector 组合；Hypothesis 以同样的组合做容错定位（[Fuzzy Anchoring](https://web.hypothes.is/blog/fuzzy-anchoring/)）。编辑器经指令改文字时同步平移锚点；协同编辑接入后锚点改用 Yjs 相对位置；仍定位失败时先按引文模糊匹配，再失败标记为失效锚点并提示。
- 不在文字里加标记：文字会被配音、字幕、全文检索、导出与助理读取，嵌入标记就得处处剥离；同一段文字可能提到多个概念、多人各自标注，标记会互相嵌套；独立关系才能单独增删、带置信度与来源、做反向查询。
- 产生方式：命令行与正文中用 Magic 的 `[[ ]]` 选中文字即生成一条关系（不改文字）；助理抽取知识时以提案批量提出（`relation.add`）；知识库实体识别给出候选，由用户或助理确认。
- 前端展示：画板取本文档的 `about`、`mentions` 关系，整单元关联在单元角上显示知识点徽标，文字锚点高亮，点击或悬停弹出知识卡片：知识点摘要（PG）；前置与后续知识点、讲这些知识点的其他文档、知识库实体的相关事实（图查询，Neo4j 返回 uid，PG 取内容并鉴权）。知识地图、概念图、十二面体导航、学习路径读同一张图。

### 规模

- 读取版本一律带 `(docId, versionNo)`。到量后投影表按 `doc_id` 哈希分区，对象表按哈希前缀分区，与类型数量无关；更大规模时以租户为分片键横向扩展。
- JSONB 列使用 lz4 压缩；超过保留期且未被固定引用的历史版本对象可归档到对象存储。
- 版本保留策略按种类配置（`aaf.sdoc.retention.{kind}`：全部 / 仅最新 / 里程碑），标注与知识点默认仅最新；未被保留版本引用的对象由回收任务清理。

### 提案与业务表

```sql
CREATE TABLE sdoc_proposal (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    uid UUID NOT NULL UNIQUE,                -- 对外标识
    version INTEGER NOT NULL DEFAULT 0,
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id) ON DELETE RESTRICT,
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
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id) ON DELETE RESTRICT,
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
    doc_id BIGINT NOT NULL REFERENCES sdoc_doc(id) ON DELETE RESTRICT,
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
    target_doc_id BIGINT REFERENCES sdoc_doc(id) ON DELETE RESTRICT,  -- 生成的课程文档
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

只投影当前版本，来源是 `sdoc_link` 与 `sdoc_node`；版本对象、字段索引、文档内部的单元树与顺序都不进图。

- 标签：`:SdocNode` 加种类标签 `:Document`、`:Template`、`:Space`、`:Knowledge`、`:Annotation`、`:Widget`、`:Plugin`、`:Type`、`:Unit`；外部对象为 `:Asset`（素材）、`:WidgetKey`（组件键）；知识库实体沿用知识库投影的节点。业务类型用属性 `typeUid`，不做标签。社区版只有一个用户库，智能文档与知识库共用，主标签带 `Sdoc` 前缀避免与其他模块的节点混淆，查询一律以 `:SdocNode` 起步。
- 开发环境 `aaf.flyway.clean-on-start=true` 清库重建 PostgreSQL 时，一并删除全部 `:SdocNode` 节点：重建后版本号从 1 重新开始，旧节点上的 `projectedVersionNo` 会大于新版本号，投影按幂等规则跳过而不再更新；删除后由 outbox 重新投影。
- 只投影参与了关系的单元（被引用、关于或提及知识、与其他单元有业务关系、使用素材、有内在时空或被放置）；普通段落不进图。
- 节点属性：`uid`（单元为 `docUid#unitKey`）、`shortCode`（仅文档）、`kind`、`typeUid`、`docUid`、`title`、`semantic`、`workspaceId`、`visibility`、`projectedVersionNo`（仅文档）、`validFrom` / `validTo`、`location`（WGS84 `point`）。

| 边 | 起点 → 终点 | 属性 |
|---|---|---|
| `CONTAINS` | 文档 → 子文档 | `mode`、`pinnedVersion`、`order` |
| `REFERS` | 单元 → 文档或单元 | `mode`、`pinnedVersion`、`viewKey` |
| `DERIVED_FROM` | 节点 → 来源节点 | 来源版本号 |
| `ABOUT` | 单元或文档 → 知识点 | `source`、`confidence` |
| `MENTIONS` | 单元 → 知识点或知识库实体 | `exact`、`source`、`confidence` |
| `BINDS_ENTITY` | 知识点 → 知识库实体 | — |
| `RELATES` | 单元 ↔ 单元、文档 ↔ 文档 | `type`（讲解、配图、先后、链接、自定义） |
| `USES` | 单元 → 素材 | — |
| `USES_WIDGET` | 文档 → 组件键 | — |
| `PLACED_IN` | 空间 → 文档或单元 | `position`、`rotation`、`scale`、`anchorKind`、`visibleWithin`、`lod` |

```cypher
CREATE CONSTRAINT sdoc_node_uid IF NOT EXISTS FOR (n:SdocNode) REQUIRE n.uid IS UNIQUE;
CREATE INDEX sdoc_node_doc  IF NOT EXISTS FOR (n:SdocNode) ON (n.docUid);
CREATE INDEX sdoc_node_type IF NOT EXISTS FOR (n:SdocNode) ON (n.typeUid);
CREATE INDEX sdoc_node_ws   IF NOT EXISTS FOR (n:SdocNode) ON (n.workspaceId);
CREATE CONSTRAINT asset_key IF NOT EXISTS FOR (a:Asset) REQUIRE (a.source, a.id) IS UNIQUE;
CREATE POINT INDEX sdoc_node_location IF NOT EXISTS FOR (n:SdocNode) ON (n.location);

// 组合树
MATCH p = (:Document {uid: $docUid})-[:CONTAINS*1..5]->(:Document) RETURN p;

// 影响分析：直接或间接用到某组件的文档（含经模板派生的）
MATCH (:WidgetKey {key: $widgetKey})<-[:USES_WIDGET]-(d:SdocNode)
OPTIONAL MATCH (d)<-[:DERIVED_FROM*1..5]-(derived:SdocNode)
RETURN DISTINCT coalesce(derived.uid, d.uid);

// 文档及其子文档涉及的知识点
MATCH (:Document {uid: $docUid})-[:CONTAINS*0..5]->(d:Document)
MATCH (u:SdocNode {docUid: d.uid})-[:ABOUT|MENTIONS]->(k:Knowledge)
RETURN k.uid, k.title, count(*) AS weight ORDER BY weight DESC;

// 讲某知识点前置知识的其他文档
MATCH (:Knowledge {uid: $kUid})<-[:RELATES {type: '先后'}]-(pre:Knowledge)<-[:ABOUT]-(u:SdocNode)
RETURN DISTINCT u.docUid, pre.title;

// 素材被哪些文档使用
MATCH (u:SdocNode)-[:USES]->(:Asset {source: $source, id: $assetId}) RETURN DISTINCT u.docUid;

// 某空间里放置了什么
MATCH (:Space {uid: $spaceUid})-[p:PLACED_IN]->(n:SdocNode) RETURN n.uid, n.title, p.position, p.lod;

// 附近发生过的事件（半径米），按世界时间排序
MATCH (n:SdocNode) WHERE point.distance(n.location, point({latitude: $lat, longitude: $lon})) < $radius
RETURN n.uid, n.title, n.validFrom ORDER BY n.validFrom;
```

投影（`DocGraphProjector`，消费 `sdoc_outbox`，以文档为单位整体替换，一个 Neo4j 事务）：`MERGE` 文档节点并更新属性 → 删除本文档发出的边与不再参与关系的本文档单元 → `UNWIND` 写入当前版本的节点与边 → 写 `projectedVersionNo` 与 `sdoc_projection_state`；已不小于本次版本号则整体跳过（幂等）。全量重建时对每份文档按 PG 当前版本执行同一流程。

保存时的包含环与深度判定不查 Neo4j：图是异步投影，可能落后于刚提交的保存；在同一 PG 事务内按 `sdoc_link` 的 `contains` 用递归 CTE 判定，查询量小。深度按包含边计：经过本文档的最长包含链（向上 + 向下）至多 5 条边，即最上层文档之下至多再嵌套 5 层子文档。

## 版本保存

```text
mutation saveSdocVersion（sdoc.doc）
  → DocEngine.checkAccess(WRITE)；内置文档 → FORBIDDEN
  → sdoc.ui 目录校验：语义类型、视图种类、组件、动作、动效、模板与槽位
  → sdoc.doc 素材：按 AssetRef.source 找 DocAssetSource 鉴权并回填 hint；锚点部件查场景清单
  → DocEngine.saveVersion（PostgreSQL 事务）
       幂等键已存在 → 返回首次结果
       基线版本号 = 当前版本号？否 → VERSION_CONFLICT
       DocValidator：JSON Schema、ID 唯一、对象大小上限、类型字段校验
       DocObjectWriter：文档 JSON → 对象树（超过 5 个子项分段）→ 计算哈希 → 查已存在 → 只插入新对象
       写 sdoc_version（root_hash、指令批、来源、幂等键），移动 head_version_id
       DocLinkExtractor：重算本文档的 sdoc_link；包含环与深度 ≤ 5（递归 CTE）
       同步投影：sdoc_snapshot、sdoc_node（文档行与单元行）、sdoc_field_index，更新 sdoc_projection_state
       DocConsumerPort.onVersionSaved（同事务）
       proposalId 非空 → 提案 APPLIED、applied_version_id；同文档其他 PENDING 提案 → STALE
       写 sdoc_outbox（graph，及以后的 vector）
  → 事务提交后：发布全局事件 sdoc.doc.version-saved；DocGraphProjector 异步投影
```

关系抽取规则（`DocLinkExtractor`）：

- `uses`：内容单元 `data` 中的 `AssetRef`，以及视图背景、节点 `props` 中的 `AssetRef`；按 `(source, id)` 去重。
- `uses_widget`：视图层中出现的组件键，按键去重。
- `contains`：元数据 `contains`；`refers`：`doc-ref` 单元与 `viewport` 节点的 `props.ref`；`doc = "self"` 不入表。
- `relates`、`about`、`mentions`、`derived_from`：内容中的 `relations` 与单元、文档的来源。
- `binds_entity`：知识点元数据中的实体绑定。
- `placed_in`：空间文档内容中的放置关系，位姿等写入关系 `props`。
- `binds`：分页视图页内节点的 `bind` 与三维锚点的 `unit`；属于呈现层，不投影到 Neo4j。
- 渲染会话与公开读取的素材白名单，取该版本的 `uses` 关系（从版本对象重算，不依赖当前投影）。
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

#### 内置文档

座舱与定义文档（组件、模块、视图、类型、插件、应用、模板、目录、文件夹、数字座舱、导航区等）与示例都以 Markdown 文件随 aaf-api 发布，放 `src/main/resources/sdoc/builtin/`，按类型分子目录（`widgets/`、`modules/`、`views/`、`types/`、`apps/`、`templates/`、`cockpit/`、`samples/` 等），每份文档一个文件：

| 部分 | 写法 | 对应 |
|---|---|---|
| 文件头 | YAML：`uid`、`shortCode`、`kind`、`typeName`、`title`、`icon`、`summary`、`tags`、`views`、`defaultView`、`contains`、`meta` 与 `revision` | 文档头与元数据 |
| 正文 | Markdown：用途与用法 | 文档说明 |
| 代码块 | `json content`、`json layouts`（有视图层时） | 内容层、视图层 |

- 这些 Markdown 是内置文档的唯一来源：新增、修改内置文档都直接改文件，改动内容或文件头时把 `revision` 加 1。前端原型的 `features/sdoc/data/` 已冻结，前端改用 GraphQL 读取后删除。
- 组件与模块的 `props`、类型的 `contentSchema` / `layoutsSchema`、视图的 `layoutSchema` 是代码契约，以组件与内容旁的 zod 为准；`apps/webui/src/features/sdoc/data/builtin-docs.test.ts` 比对 Markdown 中这些 schema 与 zod 生成的结果，不一致即失败，改了 zod 要同步改 Markdown。
- 「组件」「模块」「应用」「类型」四个类型文档在前端原型中没有 zod，直接以 Markdown 定义（`types/widget.md`、`module.md`、`app.md`、`type.md`），按 [数字座舱 · 定义文档标准](cockpit.md#定义文档标准) 写成 JSON Schema。
- 加载：`SdocBuiltinLoader` 启动时扫描全部文件，写入前按文件中的类型文档（沿 `extends` 继承的 `contentSchema` / `layoutsSchema`）校验每一份（不论是否变化），任何一份不合法即启动失败并列出全部不合法的文件；按 `uid` 写入，库中没有则新建第 1 版，`revision` 变大则追加新版本（`source = BUILTIN`，`author_type = SYSTEM`），否则跳过；文件中已删除的内置文档标记 `TRASHED`。内置文档不设所有者（`builtin = TRUE`、`visibility = SYSTEM`），只读，理由见 [sdoc_doc](#文档-sdoc_doc)。正文只供仓库中阅读，不入库；以后「导出为 Markdown」「从 Markdown 导入」复用同一格式。
- 可直接打开体验的示例（`examples/`，如示例演示）与其他内置文档一样入库，只读；「示例」文件夹按 `contains` 列出它们。用户要改，先「创建副本」（`copySdocDoc`）。
- `samples/` 是前端原型留下的模拟用户文档（最近、收藏等列表的演示数据），不入库。

复制（`copySdocDoc`，界面上统称「创建副本」，内置文档与本人文档同一入口）：来源须可读（含内置文档）；新文档为本人私有（`visibility = PRIVATE`，所有者为本人，组织与工作区取当前上下文），新 uid（UUIDv7）与 8 位 base62 短码，`derived_from_id` 指向来源，版本来源 `COPY`；复制当前版本的元数据、内容层与视图层，每人状态（收藏、收集箱）不随之带走；包含关系照搬，子文档是引用，不随之复制。定义文档（组件、模块、视图、插件、应用）的定义键按类型唯一，不能复制；垃圾箱中的文档不能复制。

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
| Query | `sdocDoc(ref)` | uid 或短码；文档头、摘要与当前快照（`doc`、`type` 按批加载，只在请求时读取）；只读，不记打开 |
| Query | `sdocDocs(filter, first, offset)` | 列表，返回 `items` 与 `total`；`filter` 可组合：分区（空间、最近、标签、收藏、收集箱、垃圾箱、应用、内置）、类型短码（含子类型）、上级文档（按包含顺序）、标签、`refs`（按 uid / 短码批量取，前端把同一时刻的单篇读取合并成一次）；分区语义见 schema 注释。列表与引用只取摘要字段（读 `sdoc_node`），不取 `doc` |
| Query | `sdocParents(uid)` | 包含本文档的父文档（PG 一层反查） |
| Query | `sdocDefinition(typeName, key)`、`sdocDefinitions(typeName, keys)` | 按键取定义：模块、视图、组件、应用、插件 |
| Query | `sdocTags`、`sdocMyStats` | 标签计数；个人统计 |
| Query | `sdocVersions(ref, first, offset)` | 版本列表，新版本在前（版本号、是否当前、来源、作者、时间）；可读文档即可看全部历史 |
| Query | `sdocVersion(ref, versionNo)` | 一个版本；`doc` 由 `DocAssembler` 沿对象树拼装（递归 CTE 取对象），与当前快照同形，只在请求时读取。素材解析与被引文档摘要未做 |
| Query | `sdocComposition(uid, versionNo, depth)` | 组合树（Neo4j）及各子文档版本摘要 |
| Query | `sdocBacklinks(uid)`、`sdocAssetUsages(source, assetId)`、`sdocKnowledge(uid)` | 引用本文档的文档；使用某素材的文档；知识卡片（Neo4j） |
| Query | `sdocSamples`、`senseCatalog` | 内置示例列表；组件 / 视图 / 动效 / 模板目录 |
| Query | `sdocExport(uid)`、`sdocProposals(docUid, status)` | 视频生成进度与结果；提案 |
| Mutation | `markSdocDocOpened(ref)` | 画板真正打开文档时记本人最近打开时间（`sdoc_doc_user`），供「最近」排序；读取不记 |
| Mutation | `copySdocDoc(ref, title)` | 复制为本人的私有文档（只本人可见、可改），规则见「内置文档」末尾 |
| Mutation | `createSdocDocs(inputs)` | 新建 `sdoc.user` 文档（可多份，uid 由前端生成）：空白、从示例、从模板、导入 |
| Mutation | `saveSdocVersion(input)` | 保存新版本（基线版本号、元数据、内容层、视图层、指令批、幂等键）；内置文档拒绝 |
| Mutation | `trashSdocDocs(uids)`、`restoreSdocDocs(uids)`、`deleteSdocDocs(uids)` | 移入垃圾箱、恢复、彻底删除 |
| Mutation | `setSdocDocUserState(uid, favorite, inInbox)` | 收藏、收集箱 |
| Mutation | `submitSdocExport(input)`、`retrySdocExport(uid)` | 提交与重试视频生成 |
| Mutation | `rejectSdocProposal(uid, reason)` | 放弃提案 |
| Mutation | `shareSdocDoc(input)`、`revokeSdocShare(slug)` | 分享或切换分享版本；撤销分享 |

前端文档解析器（`DocResolver`）的方法与上表一一对应，换成 GraphQL 实现即可，界面不改。

HTTP 端点：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/public/sdoc/render-sessions/{token}` | 渲染页读取快照，只认渲染令牌 |
| GET | `/api/public/sdoc/shares/{slug}` | 公开读取分享，匿名可达，限流 |

- 标识：文档参数接受 uid 或短码；版本以 `(docUid, versionNo)` 定位；提案、视频生成、导入任务以各自 uid 定位。
- 文档的 meta、content、views 以 `JSON` 标量传输，由前后端各自按 schema 校验；文档头、版本、引用、组合树、任务等为强类型。
- 错误经 GraphQL `errors[].extensions.code` 返回（`GraphQlBusinessExceptionResolver` 按业务异常的 HTTP 语义映射），`message` 为可直接展示的中文：`CONFLICT`（基线版本过期）、`BAD_REQUEST`（参数或校验不合法）、`FORBIDDEN`（如内置文档只读）、`NOT_FOUND`（不存在或无权，不区分）、`UNAUTHORIZED`。内容层或视图层不符合类型 schema 时为 `BAD_REQUEST`，另附 `extensions.issues`（至多 20 项，每项 `layer`（content / layouts）、`path`（层内 JSON 路径）、`message`），`message` 为第一处问题与总数。
- 结构校验：`createSdocDocs`、`saveSdocVersion` 写入前由 `DocValidator` 按类型（沿继承取到的）`contentSchema` / `layoutsSchema` 校验（JSON Schema，未写 `$schema` 按 2020-12，`format` 只作注解）；没有类型、类型未声明 schema 或文档没有该层时不校验。`copySdocDoc` 照搬源文档当前版本，不再校验。
- 所有 sdoc 操作先经 `DocEngine.checkAccess`。使用方自有的发布、导出入口（如 AIGC 站点页）留在使用方模块，保存版本统一走 `saveSdocVersion`。权限码种子随 aaf-api `db/seed` 登记，版本号落在 v700-v799。
- GraphQL 基础设施（schema 组织、鉴权接入、错误映射、分页约定、`@BatchMapping` 批量加载，前端查询键与类型生成）是 sdoc 的前置工作，项目中此前只有示例。

### 前端缓存

缓存在前端（TanStack Query），后端不另设缓存：定义类查询在 PG 中是毫秒级，开销在请求次数与传输量，后端缓存省不掉请求。

- 读取合并：同一时刻的单篇读取合并成一次 `sdocDocs(filter: { refs })`；列表与引用只取摘要字段，画板与需要内容的地方才取 `doc`；模块、视图、组件定义各取一次列表，按键从缓存中选。
- 保鲜时间按类别：内置的定义类文档（类型、组件、模块、视图、应用结构、导航、目录）会话内不过期，只在明确失效时重取；用户文档与列表保鲜较短，切回窗口时重取。
- 失效：本人保存后按文档 uid 失效（该文档的完整与摘要、包含它的列表）；他人修改或部署后内置文档变化，经全局事件 `sdoc.doc.*` 推送后失效；画板菜单提供「刷新」，重取该文档、其类型与父文档，作调试与推送中断时的兜底。
- 刷新页面后保留（暂不做）：后端提供定义类文档的版本戳（如 `sdocCatalogVersion`，取其最大更新时间），前端把定义列表持久化到 IndexedDB，刷新后先比版本戳，未变即用本地数据。定义类文档变多或弱网场景（移动端）再做；用 TanStack 持久化插件需新增依赖，须经人类同意。

### 权限

沿用项目统一的四层授权（[访问控制技术设计](../framework/security/access-control-tech-design.md)）：`AuthorizationService` 是唯一判定入口，`isAuthenticated()` 只是登录门槛。文档以「头」为权限边界：同一份文档内的内容默认同权；某个单元需要不同的所有者或分享范围时，用 `doc.extract` 把它提升为头，按自己的权限独立鉴权，不为单个节点挂访问控制表。

| 层 | sdoc 中的含义 | 判定位置 |
|---|---|---|
| L1 功能 | 权限码 `sdoc:doc:read / create / update / delete / share`（种子 `v701__sdoc_seed.sql`）；读授予全部内置角色，写与分享授予 member 及以上 | GraphQL 方法上 `hasPermission(null, …)`，常量在 `SdocAuthorities` |
| L3 数据 | 组织共享、工作区可选：文档的组织须为当前组织，工作区为空或为当前工作区；再按可见性：`SYSTEM` 人人可读，`PRIVATE` 只有所有者，`WORKSPACE` 同范围成员可读；进垃圾箱的只有所有者可见 | PG：条件写进 SQL（`SdocDocQuery`），不查全量后在内存过滤 |
| L2 关系 | 分享：新建时写 `OWNER` 关系，分享写 `EDITOR` / `VIEWER`；单篇读取在 L3 未命中时以 `sdoc_doc:{uid}#can_read` 兜底；普通列表不并入他人分享的文档，另设「与我共享」分区 | `RelationPermissionWriter` / `RelationPermissionChecker` |
| L4 策略 | 目标 `sdoc.doc` + 动作，事实为可见性、所有者、组织、工作区、类型短码，可返回需人工确认 | `AuthorizationService.authorize`，参照 `KnowledgeAccessScopeAdapter` |

字段级：类型文档的字段定义可加 `access`，声明读、写所需的关系或角色，例如 `{ "read": ["owner", "editor"], "write": ["owner"] }`。读取时把无权字段的值从快照与单元中去掉，并在响应中标出被隐藏的字段 id；保存时与基线版本比较，改动了无权写的字段即 `FORBIDDEN`。判定仍走 `AuthorizationService`（L4 事实带 `fieldId`），不另建判定逻辑。项目现有的 `FieldAccessSupport` 绑定 CRUD 实体的固定列，不适用于按类型动态定义的字段。

Neo4j 不参与授权判定：社区版没有基于角色的权限，图是最终一致，权限这类强一致判断都在 PG 完成（见「PostgreSQL 与 Neo4j 如何协作」）。图只做两件事：按节点上的 `visibility`、`workspaceId` 预先收窄结果；为「分享文件夹即分享其下文档」沿 `CONTAINS` 找候选。结果一律回 PG 按当前用户复核，无权的显示失效占位。

分步落地：

| 阶段 | 内容 |
|---|---|
| 当前（简化） | L1 读权限码；读取权限写进 SQL（`SdocDocQuery`），单篇、列表、父文档、组合树子文档、类型文档共用 |
| 列表与写入 | 写入只允许所有者，内置文档拒绝（`SdocDocWriteService`）；新建与副本为本人私有；彻底删除只限垃圾箱中的文档。新建时写 `OWNER` 关系随分享一并做 |
| 分享 | L2 关系与单篇兜底、「与我共享」分区；分享文件夹的继承：developer 核实 `ResourceRelationService` 能否沿父对象继承，不能时由 sdoc 在 PG 用递归 CTE 沿 `contains` 上溯（至多 5 层）判定 |
| 策略与字段 | L4 接入 `AuthorizationService`；类型字段的 `access` 与读取脱敏、保存校验 |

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
