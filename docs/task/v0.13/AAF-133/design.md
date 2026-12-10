---
level: Practice
layer: Model
purpose: AAF-133 3D 模型资产管理的技术设计：asset 模块与 asset_model 表、模型父子关系、知识库派生文档同步、AAF-131 知识库直存替换
status: approved
version: 0.5.0
date: 2026-12-09
author: AI/architect
review_status: D1～D14 已获人类批准（结论不变）；D15 方向 12-06 人类已确认；D16～D20 为 D15 的细化，待人类审核后开发父子关系部分
tags:
  - AAF-133
  - 3D
  - glTF
  - 资产管理
  - 知识库
related:
  - requirement.md
  - tasks.md
  - review.md
  - ../AAF-131/design.md
  - ../AAF-122/design.md
  - ../AAF-130/design.md
changelog:
  - 2026-12-09 v0.5.0 | #13317：以代码为准回写偏差——DDL 与 EntityDef 改 scene_config、D21 标为已被 scene3d D22 取代、动作端点改 /actions/* 带 body、更新 DTO 改 expectedVersion、权限码 read、上传权限表达式；新增"实现偏差"一节（同步结果走 warnings、VO 增字段、导入器 v3、BaseCrud 托管字段排除、release 时机）
  - 2026-12-08 v0.4.0 | 新增 D21 动画与表情中文显示名（人类已确认，本期不含部件与材质）：asset_model 增 display_names；解析时按内置词表补齐并对齐；创建/更新 DTO 收 displayNames、VO 返回；修改属于内容变化按 D14 重入库；GltfImporter 组成重载增显示名参数，ModelAssetProfile 增 expressionNames；EntityDef 表单增 displayNames 字段
  - 2026-12-07 v0.3.0 | 按 requirement v1.1.0 补模型父子关系：新增 D15（人类已确认）与细化决策 D16～D20；DDL 增 parent_id、mount_node、model_name、node_names 与同工作区复合外键；新增"模型父子关系"章节（层级校验与并发锁、挂载节点、组成章节与 CONTAINS_MODEL、组成变化重入库、删除约束、子模型列表）；GltfImporter 增组成重载并升 v2；接口、EntityDef、前端要点、同步清单与协调者事项相应更新；回答开放问题 11、12
  - 2026-12-07 v0.2.0 | 按 review.md 首轮评审修订：重入库改为"撤回旧派生文档 + 新建"，来源键带修订号（B1、D14）；派生接口限定已登记前缀并补权限，新增 D13 重入库计费主体（M1）；创建与替换共用文件校验并重读文件头（M2）；D7 标为需改写 AC-08/AC-14（M3）；解析移出事务（M4）；通用上传字段扩展 useFileUpload（M5）；m1～m9 全部处理
  - 2026-12-07 v0.1.0 | 初版：对照 12-07 代码编写；开放问题 1～10 给出推荐并补 D11、D12
---

# 设计：3D 模型资产管理（AAF-133）

> 🔴 高风险：新业务模块与新表、新号段、改上传入口（安全）、删列删接口、改入库管道签名、跨前后端与通用 EntityDef 组件。设计经人类审核后开发。

## 参考文档

- 需求：[requirement.md](requirement.md) v1.1.0（AC-01～AC-32、AC-11a，开放问题 1～12）
- 评审：[review.md](review.md)（首轮 1 blocker、5 major、9 minor，修订响应见其末尾）
- 被替换的设计：[AAF-131 设计](../AAF-131/design.md)
- 本体登记与确定性抽取：[AAF-122 设计](../AAF-122/design.md)（`OntologyRegistrationPort.ensure`、`prepareDeterministic`）
- 3D 渲染与演示知识库：[AAF-130 设计](../AAF-130/design.md)
- 模块边界与号段：[架构约束](../../../reference/dev/architecture-constraints.md)
- 管理后台：[页面结构规范 · 管理后台页面](../../../reference/dev/apps/webui/page-structure-standard.md#管理后台页面)

## 路径缩写

- `fw` = `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework`
- `kn` = `fw/engine/knowledge`
- `km` = `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/knowledge`
- `am` = `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/asset`（新增）
- `res` = `apps/service/aaf-api/src/main/resources`
- `web` = `apps/webui/src`

## 设计概览

资产是真理源，知识库文档是资产的派生副本。整体分三块：

| 块 | 内容 | 主要位置 |
|----|------|---------|
| 资产模块 | `asset_model` 表、模型文件上传与校验、请求内解析概要（事务外）、管理后台 EntityDef | `am`、`res/db/migration/v600__*`、EntityDef 种子 v111 |
| 模型父子关系 | `parent_id` 自引用与 `mount_node`、层级校验与并发锁、父模型派生文档"组成"章节与 `CONTAINS_MODEL` 关系、组成变化触发父模型重入库、详情预览子模型列表（D15～D20） | `am`、`kn/importer/GltfImporter`、EntityDef 种子 v111 |
| 派生同步 | 资产经知识库 Java 接口建派生文档；内容变化时撤回旧派生文档并新建（与文档库导入同一模式）；改名、撤回；知识库处理派生文档时经派生来源接口取内容 | `km/api`、`km/service`、`kn/pipeline` |
| 替换 AAF-131 | 知识库直传 GLB、`asset_profile` 列、知识库原文件接口移除；前端卡片与预览改读资产 | `km`、`kn`、v20、`web/features/knowledge` |

现状要点（12-07 代码）：

- 知识库文档处理入口是 `KnowledgeDocumentQueueService.process`：按 `file_path` 打开存储文件，以文档标题作为文件名交给 `KnowledgePipelineService.process(kbId, docId, input, filename, guard)`，管道按扩展名选导入器。
- 处理任务 ID 为 `knowledge-document:{documentId}:{stableId}`，经 `TaskInboxExecutor` 执行；inbox 中同 ID 已 COMPLETED 时直接返回旧结果，不调用 handler（`KnowledgeDocumentQueueService.java:56`、`TaskInboxStateService.java:30-72`）。**同一文档不能原地重新入库**，这是本次修订的核心约束（B1）。
- 已有的 `BUSINESS_OBJECT` 来源只有"从文档库导入"：`KnowledgeBaseService.importFromDocuments`（约 780-833 行）按来源键前缀 `doc:{id}:` 找出该库内旧版本文档，逐个 `revokeAndDeleteDocument` 撤回，再用 `uploadResource(...)` 以新来源键 `doc:{id}:v{版本}` 新建；同一来源键已存在时跳过（幂等）。本设计的派生同步完全复用这一"撤回旧文档 + 新建"模式。
- 每个知识文档冻结来源版本时都要求 `source_document_id` 非空（`DocumentKnowledgeSourceVersionAdapter.freeze`）；`DocumentSourceApi.register` 已核实接受 `sourceFileId=null`，但要求 `ownerId` 等于当前操作者且有具体组织与工作区范围（`DocumentService.java:77-100`、`844-855`）。
- `ai_knowledge_document` 唯一索引 `(knowledge_base_id, source_type, source_key) WHERE deleted = FALSE AND source_key IS NOT NULL`，一个资产可在多个知识库各有一份派生文档（开放问题 2 已解决）。
- 文件模块已有引用计数 `FileStoragePort.retain/release(fileId, FileReference)`，资产文件用它管理生命周期。
- EntityDef 已有 `upload` 字段类型，但 `UploadInput` 丢弃 `value/onChange`，内部 `FieldUpload` 依赖 react-hook-form 的 `useFormContext`；已有通用上传 hook `useFileUpload`（含 OSS 预签名直传分支）与 `useFormFileUpload`（替换时远端删除旧文件）。补齐方案见 D8 与"管理后台 EntityDef"。

## 模块依赖方向

```text
module.asset ──(Java 接口)──→ module.knowledge.api
     │                              ▲
     │ 实现 SPI                      │ 知识库只依赖自己定义的接口
     └──→ KnowledgeDerivedSourceProvider（定义在 module.knowledge.api）

module.asset ──→ aaf-framework（GltfImporter、DocumentMagicBytes、DocumentImportLimits、ImportResult）
module.asset ──→ module.system.file.api（FileStoragePort）
module.knowledge ──✗──→ module.asset（禁止，ArchUnit 规则见"测试与守护"）
```

- 资产 → 知识库：资产调用 `KnowledgeDerivedDocumentApi` 校验写权限、建或替换派生文档、改名、撤回、列出绑定，以及在知识库侧预览时校验"知识库可读且文档是派生文档"。
- 知识库 → 资产（运行时，编译期反转）：知识库在 `km/api` 定义 `KnowledgeDerivedSourceProvider`，资产模块实现它。知识库处理派生文档时，按 `source_key` 前缀找到提供者取派生内容，不知道资产模块的存在。
- `KnowledgeDerivedDocumentApi` 只对已登记提供者前缀的 `BUSINESS_OBJECT` 文档生效，文档库导入（`doc:`）等其他来源一律拒绝（M1）。该接口只供派生提供方模块调用，代码审查守护。
- 前端：知识库页面的卡片概要与预览直接调用资产接口；资产接口内部再经 `KnowledgeDerivedDocumentApi` 按知识库授权。
- 选择"拉取派生内容"而不是"推送文件副本"，理由见 ADR：资产存储中只有一份模型文件（AC-09）、描述与文件始终取最新、重试天然取到当前内容。

## 数据模型

### 号段与迁移文件

`module.asset` 是新业务板块，按[架构约束 · 数据库迁移版本号规划](../../../reference/dev/architecture-constraints.md#数据库迁移版本号规划)需登记新号段。推荐登记下一个空闲百位号段 **v600-v699**（已登记到 v500-v599 memoir）。号段登记列入"需协调者处理"，登记前不落文件。

| 文件 | 内容 |
|------|------|
| `res/db/migration/v600__asset_schema.sql` | `asset_model` 表 |
| `res/db/seed/v601__asset_seed.sql` | 菜单、按钮权限码与角色授权、字典 `asset_parse_status`、`asset_model_format` |
| `res/db/seed/view/v111__asset_entity_def.sql` | EntityDef `asset-model`（v100-v199 号段已用到 v110，下一个空闲为 v111，m1） |
| `res/db/migration/v20__knowledge_schema.sql` | 直接删除 `asset_profile` 列及其 COMMENT；新增跨知识库来源键部分索引（m7）。v20 未部署，沿用 AAF-122/131 直接改 v20 的做法 |

开发库处理：v20 校验和变化后开发库须重建（Flyway clean 后重跑），AAF-131 期间直传的 GLB 文档随之清除，不写清理脚本（禁兼容层）。

### asset_model DDL（草案）

BaseEntity 列与 v20 `ai_knowledge_document` 保持一致，developer 以 `BaseEntity` 为准核对。

```sql
CREATE TABLE asset_model (
    id               BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    stable_id        UUID NOT NULL DEFAULT gen_random_uuid(),
    version          INTEGER NOT NULL DEFAULT 0,
    org_id           BIGINT,
    workspace_id     BIGINT NOT NULL,
    parent_id        BIGINT,
    mount_node       VARCHAR(100),
    name             VARCHAR(200) NOT NULL,
    description      VARCHAR(2000),
    tags             JSONB NOT NULL DEFAULT '[]'::jsonb,
    scene_config     JSONB NOT NULL DEFAULT '{}'::jsonb,
    file_id          BIGINT NOT NULL,
    file_path        VARCHAR(1000) NOT NULL,
    file_name        VARCHAR(255) NOT NULL,
    format           VARCHAR(8) NOT NULL,
    file_size        BIGINT NOT NULL,
    content_hash     VARCHAR(64) NOT NULL,
    profile          JSONB,
    model_name       VARCHAR(60),
    node_names       JSONB,
    parse_status     VARCHAR(16) NOT NULL,
    parse_message    VARCHAR(500),
    derived_revision INTEGER NOT NULL DEFAULT 1,
    thumbnail_path   VARCHAR(1000),
    create_by        BIGINT,
    create_by_type   VARCHAR(16),
    create_time      TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_by        BIGINT,
    update_by_type   VARCHAR(16),
    update_time      TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    owner_id         BIGINT,
    delete_time      TIMESTAMP(6),
    deleted          BOOLEAN NOT NULL DEFAULT FALSE,
    remark           TEXT,
    CONSTRAINT uk_asset_model_stable_v600 UNIQUE (stable_id),
    CONSTRAINT ck_asset_model_format_v600 CHECK (format IN ('GLB', 'GLTF')),
    CONSTRAINT ck_asset_model_parse_status_v600 CHECK (parse_status IN ('PARSED', 'FAILED')),
    CONSTRAINT ck_asset_model_revision_v600 CHECK (derived_revision >= 1),
    CONSTRAINT ck_asset_model_tags_v600 CHECK (jsonb_typeof(tags) = 'array'),
    CONSTRAINT ck_asset_model_scene_config_v600 CHECK (jsonb_typeof(scene_config) = 'object'),
    CONSTRAINT uk_asset_model_id_workspace_v600 UNIQUE (id, workspace_id),
    CONSTRAINT fk_asset_model_parent_v600 FOREIGN KEY (parent_id, workspace_id)
        REFERENCES asset_model (id, workspace_id) ON DELETE RESTRICT,
    CONSTRAINT ck_asset_model_parent_self_v600 CHECK (parent_id IS NULL OR parent_id <> id),
    CONSTRAINT ck_asset_model_mount_node_v600 CHECK (parent_id IS NOT NULL OR mount_node IS NULL),
    CONSTRAINT ck_asset_model_node_names_v600 CHECK (node_names IS NULL OR jsonb_typeof(node_names) = 'array')
);
COMMENT ON TABLE asset_model IS '3D 模型资产：模型文件、元信息与解析概要的唯一真理源';
COMMENT ON COLUMN asset_model.stable_id IS '稳定标识；派生文档来源键 asset-model:{stable_id}:r{修订号} 与事实证据属性 assetId 使用';
COMMENT ON COLUMN asset_model.version IS '乐观锁版本；事务外解析后写入前校验，防止并发覆盖';
COMMENT ON COLUMN asset_model.file_id IS '系统文件 ID，经 FileStoragePort.retain 以 asset_model/file 引用持有';
COMMENT ON COLUMN asset_model.file_name IS '上传时的原文件名；传给 GltfImporter 作为模型名缺省来源';
COMMENT ON COLUMN asset_model.content_hash IS '文件内容 SHA-256；替换文件时判断内容是否变化';
COMMENT ON COLUMN asset_model.profile IS '解析概要，结构同 ModelAssetProfile；从未解析成功时为空';
COMMENT ON COLUMN asset_model.parse_status IS 'PARSED 或 FAILED；解析在请求内、写库前完成，没有对外可见的中间状态';
COMMENT ON COLUMN asset_model.derived_revision IS '派生内容修订号；描述、文件内容、组成（子模型增删改挂、子模型模型名或挂载节点变化）、重新解析或重新同步时加一，派生文档来源键带此号';
COMMENT ON COLUMN asset_model.thumbnail_path IS '缩略图路径，本期不生成，预留';
COMMENT ON COLUMN asset_model.parent_id IS '父模型 ID，同工作区（复合外键保证）；为空表示完整模型；循环由应用层在层级锁内检查';
COMMENT ON COLUMN asset_model.mount_node IS '子模型在父模型中的挂载节点名，取值须属于保存时父模型的 node_names；父模型换文件后可能失效，读时标记';
COMMENT ON COLUMN asset_model.model_name IS '解析得到的模型名（ImportResult.title：glTF 标题，缺省为原文件名去扩展名），即图谱 MODEL 实体名；父模型"组成"章节引用它';
COMMENT ON COLUMN asset_model.node_names IS '解析得到的部件与骨骼节点名（即图谱实体 {model_name}/{节点名} 的节点名部分），用于校验子模型挂载节点；不返回给前端';
CREATE INDEX idx_asset_model_workspace_v600
    ON asset_model (workspace_id, update_time DESC) WHERE deleted = FALSE;
CREATE INDEX idx_asset_model_parent_v600
    ON asset_model (parent_id) WHERE deleted = FALSE AND parent_id IS NOT NULL;
```

说明：

- 相比需求字段表增加 `file_id`（文件引用计数）、`file_name`（模型名缺省来源，见 D3）、`derived_revision`（派生来源键修订号，见 D14）以及 `model_name`、`node_names`（组成章节与挂载节点校验，见 D17、D18）。`parse_message` 采纳为正式字段。
- `parse_status` 只保留 `PARSED`、`FAILED`（m5）：解析移出事务后（M4），资产行在解析完成后才写入，`PENDING`/`PARSING` 永远不可见，按 YAGNI 删除，字典 `asset_parse_status` 同步只登记两项。这与需求"上传成功即创建资产（PENDING），随后解析"的表述不同，已列入"需协调者处理 · 需求文本改写"。
- 不加 `file_id` 外键：文件模块以 `retain/release` 管理引用，与现有业务表一致，developer 核对现有表是否有外键惯例后再定。
- 不建资产与知识库的关系表（D1）：绑定即"该知识库中存在来源键以 `asset-model:{stable_id}:` 开头的派生文档"。
- `tags` 用 JSONB 字符串数组，与 `profile` 同为 JSON 映射；不参与检索与过滤。
- `scene_config`：3D 场景配置（部件、材质、动画、表情的中文名与展示属性，可选供应商与总成），取代 D21 的 `display_names`，结构、默认值、校验与重入库范围见 [scene3d-from-asset-design.md](scene3d-from-asset-design.md#场景配置)（D22～D25、D31）。
- 父子关系列（D15～D17）：
  - `workspace_id` 在本表定为 `NOT NULL`（资源为 `WORKSPACE_REQUIRED`），使复合外键 `(parent_id, workspace_id)` 在数据库层保证父子同工作区；`parent_id` 为空时 MATCH SIMPLE 不检查。developer 核实 BaseEntity 在插入前已填 `workspace_id`。
  - `uk_asset_model_id_workspace_v600` 只为满足复合外键目标唯一性。外键 `ON DELETE RESTRICT` 只防硬删；软删父模型由应用层"有子模型禁止删除"守护（见"模型父子关系 · 删除约束"）。
  - `ck_asset_model_parent_self_v600` 在数据库层拒绝自引用；多级循环无法用 CHECK 表达，由应用层检查（D16）。
  - `model_name`、`node_names` 与 `profile` 同为解析产物：解析成功时写入，`reparse` PARSED→FAILED 时与 `profile` 一样保留原值；从未解析成功时为空。
  - `idx_asset_model_parent_v600` 支撑子模型列表、"按父模型筛选"、删除前计数与组成生成。

### v20 新增索引（m7）

跨知识库按来源键前缀查询（`list`、`rename`、删除资产时撤回全部）用不上以 `knowledge_base_id` 开头的唯一索引，在 v20 补一条部分索引：

```sql
CREATE INDEX idx_ai_knowledge_document_source_key_v20
    ON ai_knowledge_document (source_type, source_key text_pattern_ops)
    WHERE deleted = FALSE AND source_key IS NOT NULL;
```

`text_pattern_ops` 让 `source_key LIKE 'asset-model:{uuid}:%'` 走索引。仓储新增 `findBySourceTypeAndSourceKeyStartingWithAndDeletedFalse(String sourceType, String prefix)`，在 `OrgContext.runIgnoring` 内调用（派生文档的组织取知识库，可能与资产不同，如公共 3D 场景知识库）。

### 派生文档约定

| 列 | 值 |
|----|----|
| `source_type` | `BUSINESS_OBJECT` |
| `source_key` | `asset-model:{asset.stable_id}:r{asset.derived_revision}`（D14）；对象前缀 `asset-model:{stable_id}:`，提供者前缀 `asset-model:` |
| `title` | 资产名称，随改名同步 |
| `file_type` | `glb` / `gltf`（"3D 资产"筛选仍按 `file_type`） |
| `file_size` | 资产文件大小 |
| `file_path` | `NULL`：派生文档不持有存储文件，内容经派生来源接口取得；清理任务只在 filePath 非空时删存储对象（`KnowledgeDocumentCleanupQueueService.java:59-68`），不受影响 |
| `source_document_id` | 建档时用 `DocumentSourceApi.register` 建来源档案：`documentType="knowledge_source"`、`sourceFileId=null`、`sourceKey="knowledge-derived:{知识文档 stable_id}"`、**`ownerId=当前操作者`**、组织与工作区取当前上下文（与直传取 `sourceFile.uploaderId()` 一致，m4）。不得传知识库所有者，否则非所有者绑定 0302 库时 `register` 抛 FORBIDDEN |
| `owner_id` / `org_id` / `workspace_id` | 取目标知识库，与 `uploadResource` 一致；处理任务以知识库所有者身份运行（计费主体见 D13） |
| `uploaded_by` | 发起绑定或同步的操作者 |

`sourceFileId=null` 保证知识文档清理时不会连带释放资产文件。

来源档案清理（m6）：每个派生文档 `register` 一份 `knowledge_source` 记录，撤回时清理任务不删它；"撤回 + 新建"会让每次修订多一份。处理方式：developer 在 #13305 先核实知识库直传文档删除时是否清理其 `knowledge_source` 记录。有清理则派生撤回复用同一路径；没有则这是直传与派生共有的既有缺口，登记到改进意见池，本故事不单独新增 document 模块接口（避免任务外跨模块改动）。

## 接口定义

### 知识库对外接口（km/api，资产调用）

```java
package com.xuejiai.aaf.module.knowledge.api;

/**
 * 由业务对象派生的知识文档的维护入口；派生文档在知识库侧只读，只能经此接口变更。
 *
 * <p>所有方法只作用于 source_type=BUSINESS_OBJECT 且来源键以已登记 {@link KnowledgeDerivedSourceProvider}
 * 前缀开头的文档；入参前缀未登记时抛 BAD_REQUEST，文档库导入（doc:）等其他来源不受此接口影响。
 */
public interface KnowledgeDerivedDocumentApi {

    /** 校验当前操作者对每个知识库有写权限（UPDATE，默认访问模式）；任一不满足抛 FORBIDDEN。用于解析前快速失败。 */
    void requireWritable(Collection<Long> knowledgeBaseIds);

    /** 返回其中当前操作者有写权限的知识库 ID；不抛异常。用于重入库只作用于可写知识库（D13）。 */
    Set<Long> filterWritable(Collection<Long> knowledgeBaseIds);

    /**
     * 让知识库中该对象的派生文档对齐到给定修订：
     * 同来源键文档已存在时只同步标题与大小（幂等，含 PENDING 文档）；
     * 否则在执行租约内撤回该库中同对象前缀的旧派生文档（revokeAndDeleteDocument），再新建 PENDING 文档并在事务提交后入队。
     * 内部再次校验当前操作者对该知识库有 UPDATE 权限。旧文档正在处理时抛 TaskExecutionInProgressException，调用方转 409。
     * 须在事务中调用。
     */
    DerivedDocumentView ensure(DerivedDocumentCommand command);

    /** 系统更新该对象全部派生文档的标题，不重入库、不产生费用；不要求写权限，记操作审计（D6）。 */
    void rename(DerivedObjectRef ref, String title, String reason);

    /**
     * 系统撤回指定知识库中该对象的全部派生文档：走 revokeAndDeleteDocument，清理分块、向量、事实与图投影。
     * 不要求当前操作者对该知识库仍有写权限（D6），记 INFO 日志与操作审计。不存在时静默返回。
     */
    void revoke(Long knowledgeBaseId, DerivedObjectRef ref, String reason);

    /** 跨知识库列出该对象的全部派生文档；无读权限的知识库名称以"无权查看的知识库"代替。 */
    List<DerivedDocumentView> list(DerivedObjectRef ref);

    /** 知识库侧读取：校验知识库读权限、文档属于该库、来源键以 providerPrefix 开头且为 BUSINESS_OBJECT；否则 FORBIDDEN/NOT_FOUND。 */
    DerivedDocumentView requireReadable(Long knowledgeBaseId, Long documentId, String providerPrefix);

    /** 批量版本：校验知识库读权限一次，只返回其中属于该库且满足前缀与来源类型的文档。 */
    List<DerivedDocumentView> listReadable(
            Long knowledgeBaseId, Collection<Long> documentIds, String providerPrefix);

    /** 派生对象引用：providerPrefix 如 "asset-model:"，objectId 如资产 stable_id。 */
    record DerivedObjectRef(String providerPrefix, String objectId) {
        /** 对象前缀 "{providerPrefix}{objectId}:"，用于在库内定位该对象的所有修订。 */
        public String objectPrefix() { return providerPrefix + objectId + ":"; }

        /** 指定修订的来源键 "{objectPrefix}r{revision}"。 */
        public String sourceKey(int revision) { return objectPrefix() + "r" + revision; }
    }

    record DerivedDocumentCommand(
            Long knowledgeBaseId, DerivedObjectRef ref, int revision,
            String title, String fileType, long fileSize) {}

    record DerivedDocumentView(
            Long documentId,
            Long knowledgeBaseId,
            String knowledgeBaseName,
            String sourceKey,
            int revision,
            Integer status,
            String errorMessage,
            LocalDateTime updateTime) {}
}
```

与 v0.1.0 相比：删除 `reprocess`（原地重入库被 inbox 去重吞掉，B1），内容变化统一由 `ensure` 以新修订完成；增加 `filterWritable`（D13）；`rename`/`revoke`/`list` 改收 `DerivedObjectRef`，由注册表校验前缀（M1）；`DerivedDocumentView` 带 `revision`，资产据此判断"内容过期"。

### 派生来源接口（km/api，资产实现）

```java
package com.xuejiai.aaf.module.knowledge.api;

/**
 * 派生文档的内容提供者。知识库处理 source_type=BUSINESS_OBJECT 且来源键匹配前缀的文档时，由提供者给出导入结果，不读存储文件。
 * 前缀在全部提供者中唯一、以 ":" 结尾、不得与知识库保留前缀（文档库导入 "doc:"）互为前缀，启动时校验。
 */
public interface KnowledgeDerivedSourceProvider {

    /** 来源键前缀，如 "asset-model:"。 */
    String sourceKeyPrefix();

    /** 维护方显示名，如 "资产管理"；知识库据此提示"由{managedBy}维护"并拒绝写操作。 */
    String managedBy();

    /**
     * 按来源键生成派生内容（取来源对象当前内容，不按修订号取历史）。
     * 来源对象不存在、已删除或不可用时抛 NonRetryableTaskException；解析异常按 IOException 抛出，由管道判文档失败。
     */
    ImportResult load(String sourceKey) throws IOException;
}
```

v0.1.0 的 `DerivedSourceScope`（同组织校验）删除：派生文档的组织取知识库，公共 3D 场景知识库 `...0302` 属 admin 个人组织，其他组织的资产绑定它时同组织校验必然失败。来源键只能经 `ensure` 写入（知识库直传与文档库导入不会产生已登记前缀的来源键），`ensure` 前资产侧已校验资产权限、知识库侧已校验写权限，提供者按 stable_id 加载即可。

`ImportResult` 为 `kn/importer/ImportResult`（framework 类型），资产模块与知识库模块都已依赖 framework。

### 入库管道（kn/pipeline，签名变更）

把"导入"从 `process` 中拆成参数，失败语义（PROCESSING、FAILED、不可重试）保持在同一个 try 内：

```java
/** 导入一步：返回章节与可选结构；抛 IOException 判文档失败。 */
@FunctionalInterface
public interface ImportSource {
    ImportResult load() throws IOException;
}

public class KnowledgePipelineService {

    /** 原入口：按文件名选导入器后委托 processImported；行为不变。 */
    public PipelineResult process(
            Long knowledgeBaseId, Long documentId, InputStream input, String filename,
            Runnable executionGuard);

    /** 已有导入结果的入口：派生文档由提供者生成导入结果后走同一条代际入库流程。 */
    public PipelineResult processImported(
            Long knowledgeBaseId, Long documentId, String title, ImportSource source,
            Runnable executionGuard);
}
```

`TrustedKnowledgeStore.publish(RunContext, ModelAssetProfile)` 改回 `publish(RunContext)`（删 `asset_profile`）。任务队列与任务 ID 规则不改（B1 选项 A，不触及通用队列语义）。

### glTF 导入器组成重载（kn/importer，签名变更，D18）

```java
public class GltfImporter implements DocumentImporter {

    /** 本体片段新增 CONTAINS_MODEL，按"解析算法、文本句式或本体片段变化时递增"规则升版。 */
    public static final String IMPORTER_VERSION = "gltf-importer/v2";

    /** 原入口：等价于 importDocument(input, filename, List.of(), null)。 */
    @Override
    public ImportResult importDocument(InputStream input, String filename) throws IOException;

    /**
     * 带组成与显示名的导入：在常规章节之后写"组成：{模型名}"一节，并为每个不同名的子模型生成一条
     * ({模型名}, MODEL) -CONTAINS_MODEL[包含]-> ({子模型名}, MODEL) 确定性三元组。
     * 挂载节点不属于本模型当前部件或骨骼名时，省略该子模型的挂载说明行（D17）。
     * displayNames 可空；有显示名的动画、表情按 D21 写入文本与实体描述。
     */
    public ImportResult importDocument(InputStream input, String filename, List<ModelComponent> components,
            ModelDisplayNames displayNames) throws IOException;

    /** 子模型引用：modelName 为子模型解析得到的模型名（MODEL 实体名）；mountNode 为本模型中的节点名，可空。 */
    public record ModelComponent(String modelName, String mountNode) {}

    /** 动画与表情显示名（D21）：原名 → 中文名。 */
    public record ModelDisplayNames(Map<String, String> animations, Map<String, String> expressions) {}
}

/** ModelStructure 增加 nodeNames：本模型部件与骨骼的唯一节点名（与实体名 {模型名}/{节点名} 的节点名部分一致）。 */
public record ModelStructure(
        String importerVersion,
        List<ExtractedTriple> triples,
        ModelAssetProfile profile,
        OntologyFragment ontology,
        List<String> nodeNames) {}
```

- `DocumentImporter` 接口不变；组成重载只在 `GltfImporter` 上，资产模块直接依赖 `GltfImporter`（已有依赖）。
- `ModelAssetProfile` 不放节点名：节点名最多 2000 个，放进概要会随列表与预览接口下发，改为由 `ModelStructure.nodeNames` 交资产存到 `asset_model.node_names`，不对外返回。D21 起 `ModelAssetProfile` 末尾增 `expressionNames`（表情原名列表，供显示名校验与前端展示；动画原名即 `animationDrivenParts` 的键）。

### 资产 REST 接口（am/controller）

| 方法与路径 | 权限 | 说明 |
|-----------|------|------|
| CRUD `/api/asset/models`（资源 `asset.asset-model`） | `asset:model:*`（CRUD catalog） | 列表、详情、创建、更新、删除，经 BaseCrud 安全与租户管线 |
| `POST /api/asset/models/files`（multipart） | `hasPermission(null,'asset:model:create') or hasPermission(null,'asset:model:update')` | 上传并校验模型文件，返回 `AssetModelFileVO`；不建资产 |
| `POST /api/asset/models/actions/reparse`（body `{id}`） | 登录 + 具名 UPDATE 命令（`requireEntity(id, UPDATE)`） | 重新解析当前文件，返回 `AssetModelVO`（含 `warnings`） |
| `POST /api/asset/models/actions/resync`（body `{id}`） | 同上 | 可写绑定以新修订重新入库，跳过的知识库写入 `warnings` |
| `GET /api/asset/models/{id}/file` | CRUD GET | 管理后台预览：返回模型文件 |
| `GET /api/asset/models/knowledge/{knowledgeBaseId}/documents/{documentId}/file` | 登录即可，内部校验知识库读权限 | 知识库侧预览（AC-18、AC-19） |
| `GET /api/asset/models/knowledge/{knowledgeBaseId}/profiles?documentIds=` | 同上 | 知识库卡片概要批量读取 |

文件响应统一：`Content-Type` 按格式为 `model/gltf-binary` / `model/gltf+json`，`X-Content-Type-Options: nosniff`，`Content-Disposition: inline`，流式写出。

```java
public record AssetModelCreateDTO(
        @NotNull Long fileId,
        @Size(max = 200) String name,
        @Size(max = 2000) String description,
        List<@Size(max = 50) String> tags,
        Long parentId,
        @Size(max = 100) String mountNode,
        List<Long> knowledgeBaseIds,
        JsonNode sceneConfig) {}

/**
 * 除 parentId、mountNode 外字段可空：null 表示不改；knowledgeBaseIds 非 null 时为完整目标集合。expectedVersion 为读取时的乐观锁版本（实体引擎按详情 version 回传），不等返回 409。
 * parentId、mountNode 按提交值整体生效（null 即设为完整模型 / 清空挂载节点），EntityDef 表单总是提交这两个字段。
 * sceneConfig 非 null 时整体替换，与库中当前值相同视为未提交（scene3d-from-asset-design D25）。
 */
public record AssetModelUpdateDTO(
        @NotNull Integer expectedVersion,
        Long fileId,
        @Size(max = 200) String name,
        @Size(max = 2000) String description,
        List<@Size(max = 50) String> tags,
        Long parentId,
        @Size(max = 100) String mountNode,
        List<Long> knowledgeBaseIds,
        JsonNode sceneConfig) {}

/**
 * parentName 来自同页父模型批量查询；mountNodeValid 为挂载节点是否属于父模型当前 node_names，无挂载节点时为 null（D17）。
 * node_names、model_name 不返回。
 */
public record AssetModelVO(
        Long id, UUID stableId, Integer version, String name, String description, List<String> tags,
        String fileName, String format, Long fileSize, String contentHash,
        ModelAssetProfile profile, Integer partCount, Integer materialCount, Integer animationCount,
        String parseStatus, String parseMessage, Integer derivedRevision,
        Long parentId, String parentName, String mountNode, Boolean mountNodeValid,
        List<Long> knowledgeBaseIds, List<AssetKnowledgeBindingVO> knowledgeBindings,
        LocalDateTime createTime, LocalDateTime updateTime) {}

/** stale=true 表示该知识库中的派生文档修订落后于资产当前修订（操作者无写权限时未重入库，D13）。 */
public record AssetKnowledgeBindingVO(
        Long knowledgeBaseId, String knowledgeBaseName, Long documentId,
        Integer status, String errorMessage, boolean stale, LocalDateTime updateTime) {}

/** 与通用上传结果对齐：fileId 必有；模型文件不提供直链，不返回 url/key。 */
public record AssetModelFileVO(
        Long fileId, String fileName, String format, long fileSize, String contentHash) {}

/** 同步结果：本次因无写权限未重入库的知识库，前端据此提示；parentSyncs 为因组成变化重入库的父模型（D19），无则为空列表。 */
public record AssetSyncResultVO(
        AssetModelVO asset, List<Long> skippedKnowledgeBaseIds, List<AssetRelatedSyncVO> parentSyncs) {}

/** 关联资产的同步结果：父模型修订已加一，skippedKnowledgeBaseIds 为其中因无写权限未重入库、标记过期的知识库。 */
public record AssetRelatedSyncVO(Long assetId, String name, List<Long> skippedKnowledgeBaseIds) {}

/** 知识库卡片：派生文档 → 资产概要。 */
public record AssetKnowledgeProfileVO(
        Long documentId, UUID assetStableId, String name, String format, ModelAssetProfile profile) {}
```

`partCount` 等三个计数从 `profile` 展开，供 EntityDef 列表列使用；`knowledgeBaseIds`、`knowledgeBindings` 来自 `KnowledgeDerivedDocumentApi.list`，列表页不填（避免 N+1），详情填写。`parentName`、`mountNodeValid` 在列表与详情都填：按当前页的 `parent_id` 集合一次 `findAllById` 取父模型名称与 `node_names`，不逐行查询。更新、删除（子模型删除触发父模型重入库时）、`reparse`、`resync` 返回 `AssetSyncResultVO`；developer 核实 BaseCrud 更新与删除返回类型能否承载，不能时只在两个动作上返回并在更新响应头外另行提示，记 dev-log。

子模型列表不新增接口：前端用 CRUD 列表 `GET /api/asset/models?filter=parentId:eq:{id}`（按 CRUD 现有筛选参数格式），返回的 `AssetModelVO` 已含 `mountNode`、`mountNodeValid`、`parseStatus`；预览子模型复用 `GET /api/asset/models/{childId}/file`。

## 类结构

### 资产模块（am）

| 类 | 包 | 职责 |
|----|----|------|
| `AssetModelCrudConfiguration` | `am` | 注册 CRUD 资源 `asset.asset-model`、路径 `/api/asset/models`、权限前缀 `asset:model`；租户范围 `TenantScope.WORKSPACE_REQUIRED`，跨工作区不可见（AC-07） |
| `AssetModel` | `am/domain` | 实体，`@SQLDelete` 软删除，`@Version`；业务方法 `markParsed(profile, modelName, nodeNames)`、`markFailed(message)`、`replaceFile(...)`、`nextRevision()`、`assignParent(parentId, mountNode)`（`parentId` 为空时 `mountNode` 必须为空） |
| `AssetModelFormat` | `am/domain` | `GLB`/`GLTF`：扩展名、规范化 MIME；取代 `KnowledgeFileCategory` 中的模型 MIME 映射（迁移，不复制） |
| `AssetParseStatus` | `am/domain` | `PARSED`/`FAILED` |
| `AssetModelRepository` | `am/repository` | `findByStableId`（含忽略租户的查询，供派生来源与知识库侧读取）；父子关系：`countByParentIdAndDeletedFalse`、`findByParentIdAndParseStatusAndDeletedFalse`（组成生成，忽略租户）、`isAncestorOrSelf(candidateId, startId, workspaceId)`（递归 CTE）、`lockHierarchy(workspaceId)`（事务级 advisory 锁） |
| `AssetModelController` | `am/controller` | CRUD 与 `files`、`reparse`、`resync`、`{id}/file` |
| `AssetKnowledgeController` | `am/controller` | 知识库侧预览文件与概要批量接口 |
| `AssetModelService` | `am/service` | `BaseCrudService`：创建、更新、删除编排；事务外解析、短事务写入 |
| `AssetModelFileService` | `am/service` | 上传端点：先判大小、`DocumentMagicBytes` 头校验、MIME 规范化、`uploadCurrent(file, MASTER, limits)`，从 `KnowledgeDocumentUploadService` 迁出（含 `ContentTypeOverrideFile`）；`resolveModelFile(fileId)` 供创建与替换共用（M2） |
| `AssetModelParser` | `am/service` | 打开文件调用 `GltfImporter.importDocument(input, fileName)`，返回 `ImportResult`（含 `title` 与 `ModelStructure.nodeNames`）；不在事务内调用 |
| `AssetModelHierarchyService` | `am/service` | 父子关系规则：父模型存在且同工作区、自引用与循环检查、挂载节点校验、删除前子模型计数、计算受影响父模型集合（D16、D17、D19）；只在调用方事务内使用 |
| `AssetKnowledgeSyncService` | `am/service` | 绑定差集计算；按 D13 筛可写知识库后调用 `ensure`；`rename`、`revoke`、过期判定、审计原因文本；`syncParents(parentIds)`：父模型修订加一并对其可写绑定 `ensure`（D19） |
| `AssetModelDerivedSource` | `am/service` | 实现 `KnowledgeDerivedSourceProvider`：前缀 `asset-model:`，`managedBy()="资产管理"`；`load` 时查询解析成功的直接子模型，转 `ModelComponent` 调用组成重载 |
| `AssetDerivedContent` | `am/service` | 由 `ImportResult` 与资产组合派生内容：追加"模型说明"节、三元组追加 `assetId` 属性 |
| `AssetModelVO` 等 | `am/vo` | 见上 |

### 知识库模块（km）改动

| 类 | 改动 |
|----|------|
| `km/api/KnowledgeDerivedDocumentApi`、`KnowledgeDerivedSourceProvider` | 新增 |
| `KnowledgeDerivedDocumentService` | 新增，实现 `KnowledgeDerivedDocumentApi`；`ensure` 按 `importFromDocuments` 的"同键跳过 → 撤回同前缀旧文档 → 新建"顺序实现，建档复用 `KnowledgeDocumentUploadService` 的事务回调，撤回复用 `KnowledgeBaseService.revokeAndDeleteDocument`（由 private 提为包内可见）；所有入口先经注册表校验前缀，只处理 BUSINESS_OBJECT；`rename`/`revoke` 写操作审计 |
| `KnowledgeDerivedSourceRegistry` | 新增：收集提供者，启动校验前缀唯一、以 ":" 结尾、不与 `doc:` 互为前缀；`requireRegistered(prefix)`、`find(document)`、`managedBy(document)` |
| `KnowledgeDocumentRepository` | 新增 `findBySourceTypeAndSourceKeyStartingWithAndDeletedFalse`（配合 v20 新索引） |
| `KnowledgeDocumentUploadService` | 删 glTF 分支、`uploadModel`、`readModelHeader`、`ContentTypeOverrideFile`、`modelMaxSizeBytes`；对 glb/gltf 扩展名抛"3D 模型请在资产管理中上传"；新增包内方法 `createDerived(...)`（无存储文件、`source_document_id` 经 `register` 以当前操作者建档），与 `uploadResource` 共用 `registerTransactionCallbacks` |
| `KnowledgeDocumentQueueService.process` | 文档匹配派生提供者时调用 `pipelineService.processImported(..., () -> provider.load(sourceKey), guard)`，不检查 `file_path`；任务 ID 规则不变 |
| `KnowledgeBaseService` | 删 `openModelContent`、`DocumentContent`；`deleteDocument`、`retryDocument`（默认模式）、`setChunkEnabled` 对派生文档拒绝，提示"由{managedBy}维护"；运维模式 `retryMaintenanceDocument` 保留 |
| `KnowledgeBaseController` | 删 `GET /{id}/documents/{documentId}/content` |
| `KnowledgeDocument` | 删 `assetProfile` |
| `KnowledgeDocumentVO` | 删 `assetProfile`，增 `managedBy`（非派生为 null） |
| `KnowledgeFileCategory` | 删 `modelContentTypes`、`modelContentType`（MIME 映射迁到 `AssetModelFormat`），保留 `modelFileTypes` 供筛选 |

### 框架（kn）改动

| 类 | 改动 |
|----|------|
| `KnowledgePipelineService` | 拆出 `processImported` 与 `ImportSource`；删 `assetProfile(structure)`；`publish(run)` |
| `TrustedKnowledgeStore.publish` | 去掉 `ModelAssetProfile` 参数与两条 UPDATE 中的 `asset_profile` 写入 |
| `DocumentImportLimits.maxModelBytes` | 直接使用记录自身的框架中性键 `aaf.knowledge.document-import.max-model-bytes`（默认 50 MB），删除 yml 中指向 `aaf.knowledge.model-max-size-bytes` 的间接引用；资产模块注入 `DocumentImportLimits` 读取同一上限，不引入业务命名的框架配置键（m2） |
| `GltfImporter` | 增组成重载 `importDocument(input, filename, components)` 与 `ModelComponent`；`ONTOLOGY` 增 `CONTAINS_MODEL`；`IMPORTER_VERSION` 升 `gltf-importer/v2`（D18） |
| `ModelStructure` | 增 `nodeNames`（部件与骨骼唯一节点名） |
| `ModelAssetProfile`、`DocumentMagicBytes` | 不变；`GltfImporter` 仍登记在 `ImporterFactory`，知识库已无入口把 glb 文件送进来 |

## 业务流程

### 模型文件校验（M2）

上传端点与创建、替换共用同一套规则：

```text
POST /api/asset/models/files（上传端点）
  先判大小（≤ DocumentImportLimits.maxModelBytes）→ DocumentMagicBytes 头校验 → MIME 规范化 → uploadCurrent(limits)
  失败：400 + 原因，不留存储对象（AC-02）

AssetModelFileService.resolveModelFile(fileId)（创建与替换共用）
  1. FileStoragePort.requireCurrentOwner(fileId)：只接受当前操作者上传的文件，他人 fileId 拒绝
  2. StoredFile.size ≤ maxModelBytes；MIME 属于 AssetModelFormat
  3. 打开存储对象重新读取文件头，按 DocumentMagicBytes 现有 glb/gltf 规则校验（GLB 读 12 字节）
     不信任登记的 MIME：OSS 预签名直传等不经上传端点的路径在此补上头校验
  4. content_hash 取 StoredFile.contentHash，为空时读流计算 SHA-256
  返回 ResolvedModelFile(fileId, filePath, fileName, format, size, contentHash)
```

### 上传与创建（AC-01～AC-03、AC-10）

解析移出数据库事务（M4），先解析后短事务写入：

```text
前端选择文件 → POST /api/asset/models/files → 返回 fileId 等
前端提交表单 → POST /api/asset/models
阶段一（无事务，不持有数据库连接做解析）
  1. resolveModelFile(fileId)
  2. knowledgeBaseIds 非空 → KnowledgeDerivedDocumentApi.requireWritable（AC-10，任何写入之前快速失败）
     parentId 非空 → AssetModelHierarchyService 预校验父模型与挂载节点（快速失败，阶段二重查）
  3. AssetModelParser 解析（受 parseTimeoutMillis 约束）→ ParsedModel(profile, title, nodeNames) 或失败原因
阶段二（短事务）
  4. 保存资产：解析成功 PARSED + profile + model_name(title) + node_names；失败 FAILED + parse_message（如"仅支持 GLB 或内嵌资源的 glTF"，AC-03）
     名称为空时取 ImportResult.title()，再缺省取文件名去扩展名；derived_revision = 1
     parentId 非空 → lockHierarchy(workspace) → 重查父模型 → assignParent（新资产没有子孙，无需循环检查）
  5. retain(fileId, FileReference("asset_model", id, "file", "MASTER"))
  6. PARSED 且有 knowledgeBaseIds → 每个知识库 ensure(ref, revision=1)（ensure 内再校验写权限）
     FAILED 时跳过绑定，响应中 knowledgeBaseIds 为空，前端提示"解析失败的资产不会同步到知识库"
  7. PARSED 且有父模型 → syncParents({parentId})（D19）
提交后：知识库按既有入队逻辑处理派生文档
```

文件先传后建是为了让 EntityDef 表单能用 JSON 提交（D8）。上传了但未建资产的文件没有业务引用，交给文件模块现有的无引用文件处理；若文件模块没有此类清理，作为已知限制记入 dev-log，不在本故事新增清理任务。

### 编辑（AC-04、AC-05、AC-11、AC-12）

```text
阶段一（无事务）
  读取资产并 requireEntity(id, UPDATE)；记下请求中的 version
  fileId 变化 → resolveModelFile；content_hash 与当前相同 → 视为未换文件，不解析、不 retain 新文件（AC-12）
  content_hash 不同 → 解析新文件；失败 → 400 返回原因，资产与派生文档不变（D11），不进入阶段二
  knowledgeBaseIds 有新增 → 对新增部分 requireWritable
  parentId 或 mountNode 变化 → 预校验父模型与挂载节点（快速失败）
阶段二（短事务）
  再次 requireEntity(id, UPDATE)；version 不等 → 409"资产已被修改，请刷新后重试"
  parentId 变化 → lockHierarchy(workspace) → 重查父模型、循环检查、挂载节点校验（D16、D17）
  应用字段变化；内容变化（描述或文件内容）→ derived_revision + 1
  同步（见下表）；计算受影响父模型并 syncParents（D19）
提交后：换文件时 release 旧 fileId
```

| 变化 | 资产侧 | 知识库侧 |
|------|-------|---------|
| 名称 | 更新 `name` | `rename(ref, name)`，系统执行、不重入库、记审计（D3、D6） |
| 标签 | 更新 `tags` | 无（标签不进派生文本） |
| 描述 | 更新 `description`，修订加一 | 可写绑定 `ensure(新修订)`：撤回旧文档并新建；不可写绑定保留旧文档，标记过期（D13） |
| 场景配置中文名（D21 已由 D22、D31 取代） | 更新 `scene_config`；仅四组中文名变化时修订加一，播放行为与业务属性只保存 | 中文名变化时同"描述"；其余无 |
| 替换文件，`content_hash` 相同 | 不换文件、不解析 | 无（AC-12） |
| 替换文件，内容不同 | 已在阶段一解析成功；retain 新文件、写新 profile，修订加一；`stable_id` 不变（AC-05） | 同"描述" |
| 替换文件解析失败 | 拒绝本次替换（D11） | 无 |
| `knowledgeBaseIds` 新增 | — | `ensure(当前修订)` 新建 |
| `knowledgeBaseIds` 移除 | — | `revoke`（系统执行，D6） |
| 父模型、挂载节点 | 更新 `parent_id`、`mount_node`；自身修订不变 | 自身派生文档无变化；受影响父模型按 D19 重入库 |

同一次更新里描述与文件都变化只加一次修订、每库只 `ensure` 一次。新增绑定直接以当前修订建档。同一请求中一个父模型最多加一次修订。

幂等口径：

- 资产侧以"`content_hash` 与规范化后的 `description` 是否变化"决定是否加修订；未变化时不调用 `ensure`。
- 知识库侧 `ensure` 以完整来源键判重：同修订文档已存在（含 PENDING、COMPLETED、FAILED）时只同步标题与大小，重复提交不产生第二份文档。
- 每次修订都是新文档、新任务 ID，绕开 inbox 去重（B1）；同一文档被派发恢复重复投递时，仍由 inbox 与管道 fingerprint 去重。

### 派生内容生成（知识库处理派生文档时）

```text
KnowledgeDocumentQueueService.process
  → registry.find(document) 命中 asset-model:
  → pipelineService.processImported(kbId, docId, title, () -> provider.load(sourceKey), guard)
AssetModelDerivedSource.load
  1. 从来源键解析 stable_id；OrgContext.runIgnoring 按 stable_id 查资产
  2. 资产不存在、已删除或非 PARSED → NonRetryableTaskException("资产不可用")
  3. openByKey(file_path) → 查询解析成功的直接子模型（忽略租户，按 model_name、id 排序）转 ModelComponent(model_name, mount_node)
     → GltfImporter.importDocument(input, file_name, components, display_names)（无子模型时 components 为空，不写"组成"一节；显示名见 D21）
  4. AssetDerivedContent.compose：
     - 章节 = 导入器章节（有子模型时含"组成"一节）+ "## 模型说明"（level 2，正文为描述；描述为空不加）
     - 三元组 attributes 追加 assetId = stable_id（D7）
     - structure 的 importerVersion、profile、ontology 原样保留
管道后续：ensure 本体片段 → fingerprint → beginRun → 分块 → 向量 → 确定性事实（不调 LLM，D4）→ 发布
```

- 提供者总是取资产当前内容，不按修订号取历史；修订号只决定任务身份与"过期"判定。不可写知识库中保留的旧文档已经 COMPLETED，不会再被加载。
- "模型说明"一节属于结构化文档，按 AAF-131 规则全部分块不调 LLM，只做分块与向量化（AC-11 检索新描述命中）。"组成"一节由导入器生成，同样不调 LLM，其中"包含"句是确定性三元组的证据句。
- 解析在每次入库时重新执行一次，不缓存导入结果：单文件上限 50 MB、有解析超时，换来的是内容始终与资产一致。该解析发生在知识库异步任务内，不在资产请求事务中。
- 描述上限 2000 字，"模型说明"节超过 `ModelStructure.MAX_SECTION_CHARACTERS` 时由分块器正常切分，该节没有证据句，不影响完整性校验。

### 重新解析与重新同步（AC-06、AC-15）

两者都按"阶段一解析（无事务）→ 阶段二短事务写入并同步"执行：

- `reparse`：对当前文件重跑解析。
  - PARSED → PARSED：更新 profile，修订加一，可写绑定 `ensure(新修订)`（导入器版本升级后用）。
  - FAILED → PARSED：只更新状态与 profile，绑定由用户随后在表单中选择。
  - PARSED → FAILED：保留原 profile、修订与绑定，只记 `parse_message`（同 D11 的保护原则）。
  - 有父模型时：FAILED → PARSED，或 PARSED → PARSED 且 `model_name` 变化，触发父模型重入库（D19）；替换文件同理。
- `resync`：修订加一，可写绑定 `ensure(新修订)`；不可写绑定跳过并返回 `skippedKnowledgeBaseIds`（D13）。本体冲突修复后用它重新入库（AC-15），对已 COMPLETED 与 FAILED 的派生文档都生效。确认文案提示会产生向量化费用，费用记在目标知识库所有者名下。

### 删除（AC-14、AC-31、AC-32）

```text
事务内：lockHierarchy(workspace) → countByParentIdAndDeletedFalse(id) > 0 → 409"该模型仍有 N 个子模型，请先删除或改挂子模型"（AC-31）
       → list(ref) → 每个知识库 revoke（系统执行，记审计）→ 软删资产
       → 有父模型且本资产为 PARSED → syncParents({parentId})（AC-32）
提交后：release(fileId, FileReference("asset_model", id, "file", ...))
```

### 失败与冲突

| 情况 | 处理 |
|------|------|
| 派生文档入库失败（本体冲突、容量超限、解析异常） | 文档 FAILED + 原因，资产不受影响（AC-15）；`resync` 以新修订重建 |
| `ensure` 撤回旧文档或 `revoke` 时文档正在处理 | 执行租约抛 `TaskExecutionInProgressException`，资产短事务整体回滚，返回 409"派生文档入库中，请稍后再试"（D12） |
| 阶段一与阶段二之间资产被他人修改 | 乐观锁版本不等，409"资产已被修改，请刷新后重试"；已解析结果丢弃 |
| 知识库提交后入队失败 | 沿用现有回调：记错误日志并抛出；文档停在 PENDING，由现有 `KnowledgeDocumentDispatchRecovery` 重新入队（m3）；用户重复提交时 `ensure` 对同修订 PENDING 文档幂等返回 |
| 已排队的旧修订文档被撤回 | 与文档库导入替换旧版本相同：任务执行时文档已删除，按现有 handler 对缺失文档的处理结束；developer 在 #13305 用单测确认 |
| 知识库被删除 | 派生文档随知识库删除；绑定关系由派生文档表达，自然消失 |
| 组成变化时父模型派生文档正在处理 | 同 D12：子模型的短事务整体回滚，409"父模型派生文档入库中，请稍后再试" |
| 父模型被他人同时修改 | 父模型修订加一走 `@Version`，冲突时子模型短事务回滚，409"父模型已被修改，请重试" |

## 模型父子关系

> D15 方向 12-06 人类已确认；本节细化见 D16～D20。覆盖 AC-24～AC-32。

### 层级规则与校验（D16）

保存时由 `AssetModelHierarchyService` 依次校验，任一不满足返回 400 并说明原因，资产不变：

| 规则 | 校验 | 失败提示 |
|------|------|---------|
| 父模型存在且同工作区 | `requireEntity(parentId, READ)`（CRUD 租户范围，跨工作区即不存在）；数据库复合外键兜底 | "父模型不存在或不在当前工作区"（AC-26） |
| 不能以自身为父 | `parentId != id`；数据库 CHECK 兜底 | "不能把自身设为父模型"（AC-25） |
| 不能形成循环 | `isAncestorOrSelf(id, parentId, workspaceId)`：从新父模型沿 `parent_id` 向上，若经过本资产即拒绝 | "不能形成循环引用：所选父模型是当前模型的子孙"（AC-25） |
| 挂载节点 | 见"挂载节点" | 见下 |

祖先链查询（native，层级不设上限，以路径数组防御脏数据中的环）：

```sql
WITH RECURSIVE chain(id, parent_id, path) AS (
    SELECT id, parent_id, ARRAY[id]
      FROM asset_model
     WHERE id = :startId AND workspace_id = :workspaceId AND deleted = FALSE
    UNION ALL
    SELECT m.id, m.parent_id, c.path || m.id
      FROM asset_model m
      JOIN chain c ON m.id = c.parent_id
     WHERE m.workspace_id = :workspaceId AND m.deleted = FALSE AND m.id <> ALL (c.path)
)
SELECT EXISTS (SELECT 1 FROM chain WHERE id = :candidateId);
```

并发策略：两个请求同时执行"A 的父设为 B"与"B 的父设为 A"时，各自的祖先链检查都会通过。处理方式：

- 所有改变层级的写操作（创建时带父模型、改 `parent_id`、删除资产）在阶段二短事务开头取同一把事务级 advisory 锁：`SELECT pg_advisory_xact_lock(hashtextextended('asset_model_tree:' || :workspaceId, 0))`，锁随事务结束释放。
- 拿锁后**重新**查父模型、做循环检查与子模型计数，阶段一的预校验只用于快速失败。
- 锁粒度为工作区：层级变更频率低，串行化代价可忽略；只改名称、描述等不涉及层级的更新不取锁。
- 同一把锁也消除"删除父模型"与"挂到该父模型"之间的竞态：删除方拿锁后计数为 0 才软删，挂载方拿锁后发现父模型已删除即拒绝。
- developer 先在仓库中查找已有 advisory 锁封装（`pg_advisory_xact_lock`），有则复用；没有时在 `AssetModelRepository` 写 native 查询，不新建通用锁组件。

不采用：逐行 `SELECT ... FOR UPDATE` 锁祖先链（两个方向的请求按不同顺序加锁会死锁）；数据库触发器检查循环（逻辑分散到 SQL，与"业务规则在应用层"的现有做法不一致）。

### 挂载节点（D17，开放问题 12）

- 取值范围：父模型 `node_names`，即导入器得到的部件与骨骼唯一节点名，与图谱实体 `{父模型名}/{节点名}` 的节点名部分一致（含 `#下标` 去重后缀）。不含既非部件也非骨骼的空变换节点。
- 何时校验：仅在 `mountNode` 或 `parentId` 本次发生变化时校验。
  - `mountNode` 非空而 `parentId` 为空 → "未选父模型不能填写挂载节点"（AC-27；数据库 CHECK 兜底）。
  - 父模型从未解析成功（`node_names` 为空）→ "父模型解析失败，不能填写挂载节点"。
  - 不在父模型 `node_names` 中 → "挂载节点 {mountNode} 不在父模型 {父模型名称} 中"（AC-27）。
- 父模型替换文件或重新解析后挂载节点失效：
  - 不阻塞父模型的替换与重新解析，不修改子模型的 `mount_node`。
  - `AssetModelVO.mountNodeValid` 读时计算（挂载节点是否在父模型当前 `node_names` 中），列表、表单与父模型预览的子模型列表显示"挂载节点已失效"。
  - 父模型"组成"一节省略该子模型的挂载说明行，"包含"关系保留。
  - 子模型保存其他字段（描述等）时不重新校验未变化的挂载节点，用户可在方便时修正。

### 组成章节与三元组（D18）

父模型派生文档在导入器章节之后、"模型说明"之前写一节（level 2），只列解析成功的直接子模型：

```text
组成：{P}
{P} 由 2 个子模型组成。
{P} 包含子模型 RobotExpressive。
子模型 RobotExpressive 挂载于节点 {P}/RobotMount。
{P} 包含子模型 {C2}。
```

- `{P}` 为父模型的模型名（`ImportResult.title()`，D3 口径），子模型名为其 `model_name`。挂载说明行只写文本、不产生三元组；挂载节点为空或已失效时省略该行。
- 每个"包含"句生成一条三元组，主客体均为 MODEL 实体：

| 字段 | 值 |
|------|----|
| subject / subjectType | `{P}` / `MODEL` |
| predicate / relation | `包含` / `CONTAINS_MODEL` |
| object / objectType | `{子模型名}` / `MODEL`，描述"3D 模型" |
| evidenceQuote | 该"包含"句（全文唯一） |
| attributes | `source=gltf-structure`；资产侧照例追加 `assetId = 父模型 stable_id`（D7） |

- 本体片段新增关系类型（随 `GltfImporter.ONTOLOGY` 登记，所有 3D 派生文档都会声明，与是否有子模型无关）：

```java
new RelationTypeDecl(
        "CONTAINS_MODEL", "包含", "完整模型由子模型组成",
        Set.of(MODEL), Set.of(MODEL), true, false, false, "属于")
```

- 不复用 `PART_OF`：`OntologyRegistrationService` 对同编码 ACTIVE 关系要求主客体类型集合完全一致，把 MODEL 加进 `PART_OF` 主体类型会让已登记 `gltf-importer/v1` 的知识库登记冲突；新增编码只是追加登记。
- 遍历路径（AC-29）：`{P}` -CONTAINS_MODEL（包含）→ `RobotExpressive` ←PART_OF（反向名"包含"）- `RobotExpressive/Hand.L`。前提是子模型也同步到同一知识库，且两份派生文档中的 MODEL 实体 `RobotExpressive` 按名称与类型解析为同一实体（#13314 核实）。
- 消歧与边界：
  - 两个子模型 `model_name` 相同：共用一个 MODEL 实体（D3 已有风险），"包含"句去重为一句、一条三元组，挂载说明行各自保留。
  - 子模型与父模型 `model_name` 相同：不生成三元组（避免自环），改写文本行"{P} 包含同名子模型 {子模型名}。"。
  - 子模型未同步到该知识库：三元组仍写入，图谱中只有子模型的 MODEL 实体，没有其部件（需求已接受）。
  - 子模型很多时，按导入器现有单节上限拆为"组成：{P}（续N）"。

### 组成变化与重入库（D19）

组成只含**直接**子模型，所以只影响直接父模型；子模型自身的派生内容不含父模型信息，祖父模型也不受影响。

| 事件 | 重入库的资产 |
|------|-------------|
| 新建子模型（PARSED）并指定父模型 | 父模型 |
| 新建子模型解析失败 | 无（子模型不进组成，也不同步） |
| 改挂父模型 P1 → P2 | P1、P2 |
| 设为完整模型（清空父模型） | 原父模型 |
| 改挂载节点 | 父模型 |
| 子模型替换文件、重新解析后 `model_name` 变化，或 FAILED → PARSED | 子模型自身（按原规则）+ 父模型 |
| 删除子模型（PARSED） | 父模型（子模型派生文档撤回） |
| 子模型改名、改描述、改标签 | 仅子模型自身按原规则；父模型不变（组成用 `model_name`，不用资产名称） |
| 父模型替换文件、重新解析 | 父模型自身（按原规则），组成随之重新生成；子模型不变 |
| 父模型 `resync` | 父模型，带当前组成 |

`syncParents(parentIds)` 在子模型的同一短事务内执行：每个父模型 `nextRevision()`，对其绑定按 D13 只 `ensure` 可写知识库，不可写的标记过期并写入 `AssetSyncResultVO.parentSyncs`。父模型可能在操作者不可写的知识库中，这是 D13 已有口径，不新增权限放宽。设置父模型只要求对子模型有 UPDATE、对父模型可读（同工作区）。

### 删除约束（D15）

- 存在未删除子模型时拒绝删除父模型，409 并给出子模型数量（AC-31），父模型与其派生文档不变；不级联删除，也不自动把子模型置为完整模型。
- 删除子模型不受限制，触发父模型重入库（AC-32）。
- 计数与软删在层级锁内完成（见"层级规则与校验"）。

### 子模型列表（D20）

- 资产详情预览视图旁列出直接子模型：数据取 CRUD 列表 `parentId eq {id}`，每项显示名称、挂载节点（含失效标记）、解析状态；点击加载 `GET /api/asset/models/{childId}/file`，可返回父模型。
- 不拼装子模型、不做树形列表、知识库侧预览不显示子模型列表（需求范围外）。

## 动画与表情显示名（D21）

> ⚠️ 已被替换：12-09 起 `display_names`、`AssetDisplayNames`、`AssetDisplayNameDefaults` 与 `displayNames` 字段已删除，由 `scene_config`（`AssetSceneConfig`、`AssetSceneConfigDefaults`）取代，覆盖部件、材质、动画、表情四组中文名与展示属性，见 [scene3d-from-asset-design.md](scene3d-from-asset-design.md)（D22～D25、D31）。本节保留为决策记录。

> 12-08 人类已确认；本期只做动画与表情，不做部件与材质。

- 存储：`asset_model.display_names`，资产值对象 `am/domain/AssetDisplayNames`；内置词表放常量类 `am/domain/AssetDisplayNameDefaults`，按原名大小写不敏感匹配，与前端 scene3d manifest 一致。
- 词表：动画 Idle→待机、Walking/Walk→行走、Running/Run→奔跑、Dance→跳舞、Wave→挥手、Punch→出拳、ThumbsUp→点赞、Yes→点头、No→摇头、Jump→跳跃、WalkJump→边走边跳、Sitting/Sit→坐下、Standing/Stand→起立、Death/Die→倒地；表情 Angry→生气、Surprised→惊讶、Sad→难过、Happy→开心、Neutral→平静。
- 解析对齐（创建、替换文件、reparse 成功时由 `AssetModel.markParsed` 执行）：新文件中仍存在的原名保留已有显示名；不存在的原名移除；没有显示名的原名按词表补齐，词表没有的不写入（前端回退原名）。
- 接口：创建与更新 DTO 收可选 `displayNames`（`Map<String, Map<String, String>>`），只允许 `animations`、`expressions` 两个键，值去首尾空白后非空且不超过 32 字符，原名须属于本次写入后的 profile（替换文件时为新文件），否则 400 `ASSET_MODEL_DISPLAY_NAME_INVALID`。创建时覆盖在词表补齐结果之上；更新时为完整目标值，未列出的原名回退原名。VO 返回 `displayNames`，列表字段集不含。
- 原名来源：动画为 `profile.animationDrivenParts` 的键；表情为 `profile.expressionNames`（`ModelAssetProfile` 新增）。
- 同步：显示名变化属于内容变化，修订加一，按 D14 以新修订重入库，D13 规则不变；具名 UPDATE 声明 `displayNames` 字段。
- 派生文本：`GltfImporter` 收 `ModelDisplayNames`，有显示名时相关句子写作"动画 挥手（{模型名}/Wave）驱动 ……"、"{部件} 具有表情 生气（{模型名}/Angry）。"，动画、表情节标题与概览列表同样带中文名；实体名仍为 `{模型名}/{原名}`，实体描述追加"，中文名 挥手"以利中文检索。无显示名时输出与原来一致，`IMPORTER_VERSION` 不升。

## 权限模型

| 动作 | 校验 |
|------|------|
| 资产列表、详情、创建、更新、删除 | CRUD catalog `asset:model:*` + 租户与工作区范围（BaseCrud）；跨工作区不可见（AC-07） |
| `reparse`、`resync`、`files` | `files`：`hasPermission(null,'asset:model:create') or hasPermission(null,'asset:model:update')`；`reparse`、`resync`：`isAuthenticated()` + 具名 UPDATE 命令内 `requireEntity(id, UPDATE)` |
| 使用 fileId 创建或替换 | `resolveModelFile`：文件为当前操作者上传 + 重读文件头（M2） |
| 绑定知识库、内容变化重入库 | 操作者对目标知识库 UPDATE；绑定时不满足即拒绝（AC-10）；重入库只作用于可写知识库，其余标记过期（D13） |
| 改名、解绑、删除资产时撤回 | 系统执行，不要求对已绑定知识库仍有写权限（D6）；不产生费用；审计记录操作者、资产 stable_id、知识库 ID、动作与原因 |
| 派生接口的作用范围 | 只处理已登记提供者前缀的 BUSINESS_OBJECT 文档，前缀未登记抛 BAD_REQUEST（M1） |
| 知识库侧预览、概要 | `requireReadable`/`listReadable`：知识库读权限 + 文档属于该库 + 来源键前缀 `asset-model:` + BUSINESS_OBJECT；不要求资产权限（AC-18、AC-19）。通过后 `OrgContext.runIgnoring` 按 stable_id 读取资产，响应只含预览所需字段（文件流或 `AssetKnowledgeProfileVO`），支持其他组织用户读公共 3D 场景知识库（m8） |
| 知识库侧写派生文档 | 默认模式下删除、重试、启停分块一律拒绝（AC-16） |
| 派生来源加载 | 系统任务内调用；按 stable_id 忽略租户读取，不做同组织校验（理由见"派生来源接口"） |
| 设置或修改父模型、挂载节点 | 对子模型 `requireEntity(id, UPDATE)`；父模型 `requireEntity(parentId, READ)`，跨工作区视为不存在（AC-26）；父模型重入库按 D13 只作用于可写知识库 |
| 组成生成时读取子模型 | 系统任务内按 `parent_id` 忽略租户读取；子模型与父模型同工作区由外键保证 |

权限码与角色授权随 `v601__asset_seed.sql` 登记（m9）：

- 菜单"资产管理 / 3D 模型"；按钮 `asset:model:read`（CRUD 读取段为 `read`，非 `query`）、`create`、`update`、`delete`；动作复用 `update`，不单设权限码。
- 授予 `member`、`org_admin`、`admin`、`super_admin` 全部四个权限码，与知识库写权限的授予范围一致（以 `v21__knowledge_seed.sql:9-70` 的写法为准）。
- `user`、`guest` 不授予：资产管理是管理后台功能，知识库使用者凭知识库读权限预览，不需要资产权限（AC-18）。

## 管理后台 EntityDef

种子 `view/v111__asset_entity_def.sql`，slug `asset-model`，resource `asset.asset-model`，group `asset`（"资产管理"）。

| 字段 | 类型 | 说明 |
|------|------|------|
| `file` | `upload`（`accept=".glb,.gltf"`、`maxSize=52428800`、`uploadEndpoint="/api/asset/models/files"`、`writeKey="fileId"`） | 创建必填；编辑时为"替换文件" |
| `name` | `text`，maxLength 200 | 创建可空，空则取模型标题 |
| `description` | `textarea`，maxLength 2000 | 进入派生文档"模型说明" |
| `tags` | `json`（字符串数组） | 本期最小方案；标签输入组件列为后续改进 |
| `sceneConfig` | `json`（`importFile: {accept: ".json"}`），列表不显示 | 3D 场景配置，取代 `displayNames`（scene3d-from-asset-design D22、D25） |
| `parent` | `relationship`，`relationTo="asset.asset-model"`，单选，`displayField="name"`，`writeKey="parentId"`，`excludeSelf=true`（#13310 新增通用参数） | 标签"父模型"，说明"为空表示完整模型"；选项按 CRUD 租户范围只列本工作区资产（AC-26）；不排除子孙，循环由服务端拒绝（D20） |
| `mountNode` | `text`，maxLength 100 | 标签"挂载节点"，说明"父模型中的部件或骨骼名，可空"；服务端校验（D17）；`mountNodeValid=false` 时显示"挂载节点已失效"（形式由 designer 定） |
| `parentName`、`mountNodeValid` | 只读 | 列表列与失效提示 |
| `knowledgeBases` | `relationship`，`relationTo="knowledge.knowledge-base"`，`hasMany`，`writeKey="knowledgeBaseIds"` | 选项只列可写知识库；创建时默认选中 3D 场景知识库 `00000000-0000-0000-0000-000000000302`，不可写时不预选（AC-22） |
| `format`、`fileSize`、`contentHash`、`parseStatus`（dict `asset_parse_status`）、`parseMessage`、`partCount`、`materialCount`、`animationCount`、`updateTime` | 只读 | AC-04 |
| `knowledgeBindings` | 只读（形式由 designer 定） | 每个知识库的同步状态、失败原因与"内容过期"标记 |

- `actions`：`reparse`（single、sync、`/api/asset/models/actions/reparse`，请求体 `{id}`、formHeader）、`resync`（single、sync、`/api/asset/models/actions/resync`，请求体 `{id}`、formHeader、`confirmMessage` 提示费用、`visibleWhen: "$record.parseStatus === 'PARSED'"`）。EntityDef 动作只 POST 固定 endpoint、不替换 `{id}`，故路径不带 id。
- `customViews`：`{key:"preview", label:"预览", icon:"box", component:"asset-model-preview", scope:"record"}`。
- `listView`：列 name、parentName（"父模型"）、format、fileSize、partCount、materialCount、animationCount、parseStatus、updateTime；搜索 name；`filterableFields` 含 `parentId`（关系选项，操作符 `eq`）；快速筛选"解析失败"与"完整模型"（`{field:"parentId", operator:"isNull", values:[]}`，AC-24）。后端 CRUD 筛选 schema 登记 `parentId` 可筛选（`eq`、`isNull`，操作符已在 `CrudFilterOperator` 中）。

需要通用能力补齐（#13310，M5）：

- **复用 `useFileUpload`，不新建上传实现**：`useFileUpload` 增加可选参数 `endpoint`。指定时强制以 multipart 走该后端端点，跳过 `NEXT_PUBLIC_UPLOAD_MODE=oss` 的预签名直传分支，保证资产上传经过后端大小与文件头校验；未指定时行为不变。后端 `resolveModelFile` 重读文件头，即使前端被绕过也不接受伪造文件（M2）。
- **`UploadInput` 改为直接使用 `useFileUpload`**：不再包装依赖 `useFormContext` 的 `FieldUpload`；上传成功后经 `FieldProps.onChange` 写入 `writeKey` 对应的值（`fileId`），表单以 JSON 提交。`UploadField` 类型增加 `uploadEndpoint`、`writeKey`，均可选，未声明的 upload 字段行为不变。
- **不做远端删除**：EntityDef 上传字段在替换、清除时不调用 `DELETE /system/files`（不复用 `useFormFileUpload` 的删除逻辑）。旧文件由资产服务在提交后 `release`，文件模块在引用归零后处理；仍被 `asset_model` 引用的文件不会被前端删除。developer 在 #13303 核实 `DELETE /system/files` 对存在 retain 引用的文件的行为，若会物理删除，转协调者评估文件模块加固（跨模块，不在本故事顺手改）。
- 结果类型：`AssetModelFileVO` 与 `useFileUpload` 的结果对齐到 `fileId` 必有；`url`/`key` 若在现有结果类型中为必填，#13310 改为可选或按 endpoint 区分结果类型，developer 核实后定。
- 关系字段的"只列可写知识库"与"默认值按 stable_id 指定、不在选项中则不预选"：developer 先核实 CRUD 选项接口与关系字段是否已支持；不支持时作为通用参数补齐（如选项请求带 `operation=UPDATE`），不为资产写专用组件。
- 父模型关系字段（D20）：自引用（`relationTo` 等于本实体资源）单选、`excludeSelf`（编辑时从选项中去掉当前记录 id，新建时无效果）、清空后提交 `parentId=null`；列表筛选栏对关系字段渲染选项并支持 `isNull` 快速筛选。developer 先核实已有支持，缺失部分以通用可选参数补齐，未声明时行为不变。

## 前端页面结构（交给 designer 的要点）

管理后台（EntityDef 通用渲染）：

- 上传表单：文件选择后立即上传并显示文件名、大小、格式；上传失败就地显示原因（超限、非 glTF）；知识库多选默认 3D 场景知识库。
- 解析失败：表单与列表显示 `parseMessage`；创建时若选了知识库而解析失败，提示"解析失败的资产不会同步到知识库"。
- 详情页"预览"自定义视图 `asset-model-preview`：复用共享预览（旋转缩放、动画、表情、点选部件、驱动关系），数据走 `GET /api/asset/models/{id}/file` 与详情接口；同步状态列表在详情中展示（通用字段或预览视图侧栏，由 designer 决定，遵守"能用通用界面表达的不进自定义视图"）。
- 同步状态需表达"内容过期"：提示"你对该知识库没有写权限，内容未更新；需由有写权限的用户重新同步"（D13）。保存或 `resync` 返回 `skippedKnowledgeBaseIds` 时给出同样提示。
- 409 冲突提示两种文案："派生文档入库中，请稍后再试"、"资产已被修改，请刷新后重试"。
- `resync` 确认框说明会重新向量化并计费。
- 父子关系（D15、D17、D19、D20）：
  - 表单"父模型"关系选择与"挂载节点"输入；挂载节点被拒时就地显示服务端原因（AC-27）；循环与跨工作区被拒的提示（AC-25、AC-26）。
  - 列表"父模型"列、按父模型筛选、"完整模型"快速筛选（AC-24）。
  - 详情预览视图旁的子模型列表：名称、挂载节点、解析状态、"挂载节点已失效"标记；点击切换预览、可返回父模型；解析失败的子模型是否可点由 designer 定；无子模型时不显示列表（AC-28）。
  - 删除有子模型的父模型被拒（409，带数量）的提示文案（AC-31）。
  - 保存结果中 `parentSyncs` 非空且含跳过的知识库时，提示"父模型 {名称} 在以下知识库中内容过期"（D13、D19）。

知识库详情页（`web/app/studio/knowledge/[id]`）：

- 上传组件不再接受 glb/gltf，提示"3D 模型请在资产管理中上传"（入口链接到资产后台）。
- "3D 资产"筛选显示派生文档与同步状态；卡片计数取 `GET /api/asset/models/knowledge/{kbId}/profiles`。
- 派生文档卡片与文档详情不显示删除、重试、启停分块，显示"由资产管理维护"（`managedBy`）。
- 预览改用资产接口 `.../knowledge/{kbId}/documents/{docId}/file`。
- 派生文档 id 随修订变化：前端只用文档列表当前返回的 id，不持久保存；资产保存、`reparse`、`resync` 成功后失效知识库文档列表与资产概要查询（对称性 #11）。

前端代码组织：

- 新增 `web/features/asset/`：`api` hooks（TanStack Query）、`components/AssetPreviewDialog.tsx`（由 `features/knowledge/components/AssetPreviewDialog.tsx` 迁入并泛化为"模型地址 + 概要 + 标题"，资产后台与知识库共用）、`register-custom-views.ts`（注册 `asset-model-preview`，在 `sections/entity/view/entity-module-route.tsx` 副作用引入）。
- `web/lib/types/knowledge.ts`：删 `assetProfile` 与对应 `ModelAssetProfile` 引用，增 `managedBy`；`ModelAssetProfile` 类型移到 `web/lib/types/asset.ts`。
- `web/lib/api/rest/knowledge/knowledge.ts`：删 `documentContent` 与 `useKnowledgeDocumentContent`。
- 服务端数据只进 TanStack Query，预览交互状态留在组件内。

## 替换清单（禁兼容层）

| AAF-131 产物 | 处置 | 任务 |
|--------------|------|------|
| `KnowledgeDocumentUploadService` glTF 分支、`uploadModel`、`ContentTypeOverrideFile`、`modelMaxSizeBytes` | 删除；校验逻辑迁到 `AssetModelFileService`；知识库对 glb/gltf 明确拒收 | #13303、#13308 |
| `aaf.knowledge.model-max-size-bytes` | 删除该键与 yml 间接引用，统一用 `aaf.knowledge.document-import.max-model-bytes`，不保留旧键 | #13303 |
| `DocumentMagicBytes` glb/gltf、`uploadCurrent(file, purpose, limits)` | 保留，改由资产上传与 `resolveModelFile` 使用 | #13303、#13304 |
| `GET /api/knowledge-bases/{id}/documents/{documentId}/content`、`openModelContent`、`DocumentContent` | 删除（AC-20） | #13308 |
| v20 `asset_profile` 列与 COMMENT | 直接删除 | #13308 |
| `publish(run, ModelAssetProfile)`、`KnowledgePipelineService.assetProfile` | 改为 `publish(run)` | #13308 |
| `KnowledgeDocument.assetProfile`、`KnowledgeDocumentVO.assetProfile` | 删除（AC-21） | #13308 |
| `KnowledgeFileCategory.modelContentType(s)` | 删除，MIME 映射迁到 `AssetModelFormat`；`modelFileTypes` 保留 | #13303、#13308 |
| 前端 `DocumentUpload` 的 glb/gltf | 删除 | #13313 |
| 前端 `assetProfile` 类型与卡片读取 | 改读资产概要接口 | #13313 |
| 前端 `knowledgeApi.documentContent` / `useKnowledgeDocumentContent` | 删除，预览改读资产接口 | #13313 |
| 前端"解析待上线"分支 | AAF-131 #13106 已删除，无需处理 | — |
| `AssetPreviewDialog`（`features/knowledge`） | 迁到 `features/asset` 并泛化，知识库页改为引用 | #13312 |
| `GltfImporter`、`ModelStructure`、`ModelAssetProfile`、确定性抽取、本体片段登记、`ModelViewer` | 保留 | — |
| 文档列表 `fileCategory=MODEL_3D` | 保留，派生文档 `file_type` 为 glb/gltf | — |

AAF-131 未完成任务的改写口径（由协调者改 AAF-131 tasks.md）：

| 任务 | 改写 |
|------|------|
| #13108 确定性实体验收单测 | 保留在 AAF-131，内容不变：它在管道与消歧层测试，与上传入口无关；RobotExpressive 样本 `src/test/resources/gltf/` 仍需补齐 |
| #13110 联调 | 标 ❌ 取消，由 AAF-133 #13315 承接；入口改为资产管理上传，验证项沿用（入库、检索、图谱、卡片、预览、3D 场景页冒烟） |
| #13111 验收测试 | 标 ❌ 取消，由 AAF-133 #13316 承接；AAF-131 二期 Feature 的场景改写为"经资产同步入库"，一期"知识库直传"Feature 作废（被 AC-20 取代） |
| #13112 文档同步 | 改写后并入 AAF-133 #13317：PRD 多模态矩阵写"GLB/glTF 经资产派生进入知识库，知识库不支持直传"，`nexus-knowledge-tech.md` 补派生来源接口与确定性抽取 |

## 同步修改清单（接口签名变更，协调者同步）

| 位置 | 改动 |
|------|------|
| `KnowledgePipelineService.process` 及其单测 `KnowledgePipelineServiceTest` | 内部委托 `processImported`；单测补 `processImported` 用例 |
| `TrustedKnowledgeStore.publish` 与 `TrustedKnowledgePublishTest`、`TrustedKnowledgeStoreRunTest` | `publish(run)` |
| `KnowledgeDocumentVO` 构造点（`toDocumentVO` 等两处） | 删 `assetProfile`、增 `managedBy` |
| `KnowledgeDocumentQueueService` | 派生分流（任务 ID 规则不变） |
| `KnowledgeDocumentUploadService` | 删模型分支、增 `createDerived` |
| `KnowledgeBaseService` | 删原文件接口；派生只读守卫；`revokeAndDeleteDocument` 提为包内可见 |
| `KnowledgeDocumentRepository` | 新增按来源类型与来源键前缀的跨库查询 |
| `DocumentImportLimits` 与 yml | 删 `aaf.knowledge.model-max-size-bytes` 间接引用 |
| `web/lib/types/knowledge.ts`、文档列表 hook、知识库详情页、三处测试夹具（AAF-131 dev-log 记录的 `assetProfile: null`） | 删 `assetProfile`、增 `managedBy` |
| `web/lib/hooks/use-file-upload.ts` 及其使用方 | 增可选 `endpoint`；结果类型 `url`/`key` 视核实结果改为可选 |
| `web/features/entity-engine` `UploadInput`、`UploadField` 类型 | 增 `uploadEndpoint`、`writeKey`；`UploadInput` 改用 `useFileUpload` |
| `GltfImporter`（`IMPORTER_VERSION` v1→v2、组成重载、`ONTOLOGY` 增 `CONTAINS_MODEL`）及 `GltfImporterTest`、AAF-131 #13108 中断言 `gltf-importer/v1` 的用例 | 版本号与片段断言随之更新（D18） |
| `ModelStructure` 构造点（`GltfImporter`、管道与可信存储单测夹具） | 增 `nodeNames` 参数 |
| `web/features/entity-engine` 关系字段 `RelationshipField` 类型与选项请求 | 增可选 `excludeSelf`；自引用单选与清空提交 null（D20） |

## 测试与守护

- ArchUnit（`LayeringTest` 激活后）：`..module.knowledge..` 不得依赖 `..module.asset..`。激活前 architect 在代码审查中检查 import。
- B1 回归：#13305 单测模拟 inbox 中旧任务已 COMPLETED，断言内容变化后的 `ensure` 产生新文档与新任务 ID、管道实际执行；#13306 单测断言 COMPLETED 派生文档在改描述与 `resync` 后都重新入库。
- Java 单测样本：`RobotExpressive.glb` 放 `apps/service/aaf-framework/src/test/resources/gltf/`（AAF-131 待补），资产模块单测放 `aaf-api` 测试资源的同名目录，不跨项目读取。
- tester 用真实 PostgreSQL/Neo4j 覆盖 AC-08、AC-11～AC-15（`*AcceptanceTest.java`），回指按改写后的 AC 在 PostgreSQL `ai_knowledge_fact_evidence.attributes` 验证；前端 AC-06、AC-16～AC-18、AC-22 用 `*.accept.test.tsx`，AC-23 走 3D 场景页冒烟清单（AAF-131 dev-log #13103）。
- 父子关系：developer 单测覆盖层级规则、挂载节点、组成章节与三元组、组成变化的重入库集合；层级锁与复合外键、递归 CTE 需真实 PostgreSQL，由 tester 在 `*AcceptanceTest.java` 覆盖 AC-24～AC-27、AC-29～AC-32（含两请求并发互设父模型只有一个成功），AC-28 用 `*.accept.test.tsx`。
- 父模型样本 P：单测用代码内构造的内嵌资源 glTF（含一个名为 `RobotMount` 的网格节点、`asset.extras.title` 为 `{P}`）；验收样本由 tester 按同一结构准备并放测试资源目录（见"需协调者处理"）。

## 需人类确认的决策

| # | 问题 | 推荐 | 理由 | 备选 |
|---|------|------|------|------|
| D1 | 绑定 0..n 且不建关系表（开放问题 1） | 采用；绑定 = 该库存在该对象前缀的派生文档 | 派生文档已有唯一索引 `(kb, source_type, source_key)`，状态即同步状态；解析在写库前完成，"选择了但未同步"的中间态不存在，无需另存目标集合 | 建 `asset_model_knowledge_binding` 表：能保存解析失败时的选择与绑定级配置，代价是两处真理源需对齐 |
| D2 | 唯一索引是否按知识库划分（开放问题 2） | 已核实按知识库划分，无需改唯一索引；另补跨库前缀查询索引（m7） | v20 `uk_ai_knowledge_document_source_v20` 含 `knowledge_base_id` | — |
| D3 | 名称/标签变化是否重入库；实体名前缀取什么（开放问题 3） | 名称只改派生文档标题，标签不进知识库；实体前缀沿用 glTF 标题，缺省用上传原文件名（`file_name`），与资产名称无关 | 改名不改变图谱实体身份，不触发重新抽取与费用；与 AAF-131 实体身份规则一致。风险：同一知识库中两个 glTF 标题相同的资产共用 `{模型名}/{节点名}` 实体，事实证据各自带 `assetId`，撤回一个不影响另一个，行为正确但图谱上不可区分 | 前缀取资产名称：改名需重入库且实体身份变化，旧实体在其他文档中仍被引用时会分裂 |
| D4 | "模型说明"是否走 LLM 抽取（开放问题 4） | 不走，只分块与向量化 | 沿用 AAF-131"结构化文档全部分块不调 LLM"；描述检索靠向量与关键词命中（AC-11） | 对该节单独 LLM 抽取：需在管道中按节区分来源，改动抽取完整性校验口径 |
| D5 | 知识库侧读资产概要与文件的依赖方向（开放问题 5） | asset → knowledge：前端调资产接口，资产接口经 `KnowledgeDerivedDocumentApi.requireReadable` 授权；知识库处理派生文档经 `km/api` 定义、资产实现的 `KnowledgeDerivedSourceProvider` 取内容 | 编译期单向依赖；模型文件只存一份；内容取最新 | 推送文件副本（沿用 `uploadResource`）：每库复制一份模型，描述需另找存放位置；framework 层端口：派生来源与业务模块有关，放 framework 不合适 |
| D6 | 失去写权限时改名/解绑/删除是否仍可执行（开放问题 6） | 允许，系统执行并记审计（操作者、资产 stable_id、知识库、动作、原因）；仅限不产生费用的改名与撤回 | 否则资产删不掉、派生文档变孤儿；改名与撤回不计费 | 拒绝：需要知识库管理员配合，资产无法独立维护 |
| D7（需改写需求） | 回指资产写在哪里（开放问题 7） | `stable_id` 写入该派生文档全部确定性事实证据的 `attributes.assetId`（`ai_knowledge_fact_evidence`），不写 MODEL 实体属性；AC-08、AC-14 按"需协调者处理"中的文本由 product 改写 | 实体在多文档间共享，证据随文档撤回而撤销，天然满足"撤回后不再回指"；主键在库重建后会复用，stable_id 稳定且与来源键一致。Neo4j 投影是否携带证据属性未核实，本期验收以 PostgreSQL 为准 | 写到 MODEL 实体属性：符合原 AC 字面，但撤回一份文档时需判断实体是否仍被其他资产引用，要改消歧写入与图投影，成本高且易出错 |
| D8 | EntityDef 表单是否支持文件上传（开放问题 8） | 补齐通用 upload 字段：扩展 `useFileUpload`（可选 `endpoint`，指定时不走 OSS 直传），`UploadInput` 直接用它并把 `fileId` 写入 `writeKey`；不做远端删除 | 符合管理后台"统一 EntityDef、禁手写页"；复用已有上传 hook，不新建第三套；后端重读文件头兜底 | 上传放在 customView 或动作里：违反"写操作在 actions 声明、能用通用界面的不进自定义视图" |
| D9 | 新表迁移版本与开发库清理（开放问题 9） | 登记新号段 v600-v699：`v600__asset_schema.sql`、`v601__asset_seed.sql`；EntityDef 用 `view/v111__asset_entity_def.sql`；`asset_profile` 直接从 v20 删除、v20 补来源键索引；开发库重建，不写清理脚本 | 新业务板块按号段规则独占百位号段；v20 未部署 | 把 `asset_model` 写进 v20：混入知识库 schema，违背模块号段；在 v20 之外写删列迁移：未部署前属于多余兼容步骤 |
| D10 | 相同内容重复上传（开放问题 10） | 本期允许，不提示不拒绝 | 需求已列为范围外；同一资产替换为相同文件时由 `content_hash` 跳过（AC-12） | 工作区内按哈希提示：需加索引与交互，后续再做 |
| D11 | 替换文件解析失败 | 拒绝本次替换，资产保留原文件与派生文档 | 避免已同步的资产因坏文件被撤回或派生文档内容失效 | 接受替换并置 FAILED、撤回全部派生文档：用户误操作代价大 |
| D12（变更） | 解析时机；处理中冲突怎么办 | 创建、替换、重新解析时在请求内、**数据库事务外**同步解析（受 `parseTimeoutMillis` 约束），解析完成后短事务写入并以乐观锁防并发覆盖；派生文档处理中时撤回或替换返回 409 | 去掉异步解析就不需要保存"待同步的知识库选择"（支撑 D1）；事务外解析不占连接池（M4）；409 与知识库现有删除文档行为一致 | 异步解析 + 关系表保存目标集合 + 资产侧重试任务：多一套任务与状态，对 MVP 收益小 |
| D13（新增） | 内容变化或 `resync` 重入库时，费用记谁、操作者对部分已绑定知识库失去写权限怎么办 | 重入库只作用于操作者当前可写的知识库，费用照现状记知识库所有者；不可写的知识库保留旧派生文档，在绑定状态中标记"内容过期"，并在响应中列出跳过的知识库 | 写权限即知识库所有者对"谁能在本库产生费用"的授权；不可写时不替所有者花钱，也不阻塞资产保存；过期由修订号比较得出，无需新存储 | B：系统执行全部重入库并记审计——内容始终一致，但失去写权限的人仍能反复让他人付费；C：费用记到操作者名下——需改处理任务的执行身份与计费归属（`runAsOwner`），属于知识库通用语义变更，不推荐在本故事做 |
| D14（新增） | 派生文档如何重新入库（B1） | 来源键带修订号 `asset-model:{stable_id}:r{derived_revision}`；内容变化时修订加一，`ensure` 撤回该库旧修订文档并新建，与文档库导入 `doc:{id}:v{版本}` 同一模式 | 新文档天然产生新任务 ID，绕开 inbox 去重，不改通用队列；同修订幂等；修订号同时支撑 D13 的过期判定。代价：派生文档 id 随修订变化，前端按列表当前 id 访问；AC-08 来源键文本需改写 | B：任务 ID 加入代际（如 `ingest_fence`），保持文档 id 不变——改 `KnowledgeDocumentQueueService.taskId` 与派发恢复，属于知识库通用队列语义变更，需协调者另行评估；C：来源键不带修订、仅撤回 + 新建——可解 B1，但无法判定过期，D13 推荐方案无法落地 |
| D15（12-06 人类已确认） | 模型父子关系的形态 | `asset_model.parent_id` 自引用（可空即完整模型，同工作区，禁自引用与循环）+ 可选 `mount_node`；不建父子关系表；完整模型预览自身文件，详情预览旁列子模型可切换；后台"父模型"列 + 按父模型筛选 + 表单关系字段；父模型派生文档增"组成"一节与"包含"三元组；有子模型禁止删除父模型 | 人类已确认方向；一个子模型只有一个父模型，单列即可表达，无需第二处真理源 | — |
| D16（新增，12-06 人类已确认） | 同工作区与循环如何保证，并发下怎么办 | 同工作区用复合外键 `(parent_id, workspace_id)` + 应用层 `requireEntity`；自引用用 CHECK；循环在应用层用递归 CTE 检查祖先链；所有层级写操作（带父创建、改父、删除）在短事务开头取工作区级 advisory 事务锁后重新校验 | 数据库能表达的约束交给数据库；多级循环只能在应用层查；工作区锁同时消除互设父模型与"删父 vs 挂父"两种竞态，层级变更少，串行化代价小 | 逐行 `FOR UPDATE` 锁祖先链：加锁顺序不同会死锁；触发器查循环：规则分散到 SQL；只做应用层检查不加锁：并发可产生环 |
| D17（新增，12-06 人类已确认） | 挂载节点校验口径；父模型换文件后挂载节点失效怎么办 | 保存时、且仅当父模型或挂载节点变化时，校验挂载节点属于父模型 `node_names`（部件与骨骼名，即图谱实体节点名）；父模型换文件或重新解析不阻塞、不改子模型，失效挂载节点保留，读时 `mountNodeValid=false` 提示，"组成"一节省略其挂载行 | 挂载节点与图谱实体同口径，组成文本可直接引用 `{P}/{节点名}`；不阻塞父模型更新，避免一个子模型卡住整机替换；不自动清空，保留用户意图便于修正 | 允许任意 glTF 节点名：空变换节点不是图谱实体，文本引用不到；失效时自动清空：丢失信息且对用户不可见；失效时阻止父模型换文件：父模型维护被子模型绑架 |
| D18（新增，12-06 人类已确认） | "组成"一节和"包含"关系由谁生成、用什么关系类型、实体怎么命名 | `GltfImporter` 增组成重载生成章节与三元组（与其他结构三元组同一套句式唯一与证据规则）；新增关系类型 `CONTAINS_MODEL`（MODEL→MODEL，名"包含"，反向"属于"），随 3D 片段登记，`IMPORTER_VERSION` 升 v2；主客体为模型名（D3 口径：glTF 标题，缺省原文件名），子模型名取 `asset_model.model_name`；同名子模型合并为一条，与父同名不生成 | 确定性生成放在导入器，复用其分节、证据句去重与三元组构造，不在资产模块再写一份；新编码只追加登记，不与已登记的 `PART_OF` 冲突；模型名与子模型自身文档中的 MODEL 实体同名，图谱可连通 | 复用 `PART_OF`（子模型 属于 父模型）：需把 MODEL 加入其主体类型，已登记库同编码约束不一致会登记冲突；在资产模块拼章节：需复制导入器的分节与证据规则，属并行实现 |
| D19（新增，12-06 人类已确认） | 组成变化触发哪些资产重入库 | 只重入库受影响的直接父模型（改挂时新旧两个），在子模型的同一短事务内修订加一并按 D13 `ensure` 可写知识库，跳过的写入 `parentSyncs`；子模型自身与祖父模型不重入库；子模型改名不影响父模型 | 组成只列直接子模型，影响面最小；与 D13、D14 同一机制，不新增任务类型 | 异步事件触发父模型重入库：保存与父模型冲突解耦，但多一套事件与失败补偿；同时重入库子模型：子模型内容不含父模型信息，属于无效费用 |
| D20（新增，12-06 人类已确认） | 父模型选项与筛选怎么做；子模型列表数据从哪来 | 关系字段选项按 CRUD 租户范围只列本工作区，补通用可选参数 `excludeSelf` 去掉自身；不排除子孙（服务端拒绝）；"父模型为空"用列表快速筛选 `isNull`；子模型列表复用 CRUD 列表 `parentId eq`，不新增接口 | 复用已有关系字段与筛选操作符；排除子孙需选项接口理解层级，属于资产专用逻辑，收益只是少一次报错 | 选项接口按层级排除子孙：通用组件需感知资产层级；新增子模型专用接口：与 CRUD 列表重复 |

## 设计决策（ADR）

| 决策 | 选择 | 原因 |
|------|------|------|
| 真理源 | `asset_model`；知识库只存派生文档 | 人类已确认方向；模型不随知识库删除而丢失 |
| 派生内容交付 | 知识库按来源键向提供者拉取导入结果 | 文件只存一份；描述与文件取最新；重试即取当前内容；知识库不依赖资产 |
| 管道改动 | 拆出 `processImported(..., ImportSource, ...)`，不新增并行管道 | 派生文档与普通文档共用代际、本体登记、确定性抽取、完整性校验 |
| 重新入库 | 修订号来源键 + 撤回旧文档并新建（D14） | 同一文档 ID 的任务被 inbox 去重；复用文档库导入的替换模式，不改通用队列 |
| 建档与撤回 | 复用 `uploadResource` 的事务回调与 `revokeAndDeleteDocument` | 现有 BUSINESS_OBJECT 模式，禁止并行抽象 |
| 派生接口范围 | 只作用于已登记提供者前缀的 BUSINESS_OBJECT 文档 | 防止经公开接口改动文档库导入等其他文档（M1） |
| 绑定 | 不建表，派生文档即绑定 | 唯一索引已按知识库划分；状态无需双写 |
| 解析时机 | 请求内、事务外同步解析；短事务写入 + 乐观锁 | 消除中间态；不占连接池；50 MB 上限与超时保证请求有界 |
| 幂等 | 资产侧比 `content_hash` 与描述；知识库侧按完整来源键判重 | 不加摘要列 |
| 文件校验 | 上传端点与 `resolveModelFile` 共用规则，后者重读文件头并校验所有者 | 防越权引用他人文件与绕过上传端点的伪造文件（M2） |
| 回指 | 事实证据属性 `assetId = stable_id` | 随文档撤回；稳定；需求文本改写见 D7 |
| 授权 | 资产与知识库权限独立；绑定与重入库要写权限，改名与撤回系统执行，预览要知识库读权限 | 需求"权限"一节；D13 |
| 上传入口 | 资产专用上传端点 + 扩展 `useFileUpload` 的通用 upload 字段 | 管理后台统一 EntityDef；复用已有上传 hook；其他上传入口继续拒收 GLB |
| 配置 | 模型大小上限只用框架中性键 `aaf.knowledge.document-import.max-model-bytes` | framework 不出现业务模块命名 |
| 号段 | 新登记 v600-v699；EntityDef 用 v111 | 新业务板块独占号段 |
| 父子关系存储 | `parent_id` 自引用 + 复合外键 + CHECK，不建关系表（D15、D16） | 单父模型；同工作区由数据库保证 |
| 层级并发 | 工作区级 advisory 事务锁内重新校验（D16） | 消除互设父模型与删父挂父竞态，无死锁 |
| 组成生成 | `GltfImporter` 组成重载 + `CONTAINS_MODEL`（D18） | 复用导入器确定性规则；新编码追加登记不冲突 |
| 组成变化 | 只重入库直接父模型，按 D13（D19） | 影响面最小，复用修订号机制 |
| 显示名 | 资产列 `display_names` + 内置词表补齐，经导入器可选参数写入派生文本（D21）；12-09 起由 `scene_config` 取代（scene3d-from-asset-design D22～D31） | 实体身份不变；中文检索可命中；复用修订号重入库 |

## 风险

| 风险 | 影响 | 应对 |
|------|------|------|
| 通用 UploadField、`useFileUpload`、关系字段补齐波及其他页面 | 其他上传入口与管理页行为变化 | 新参数可选，未声明时行为不变；#13310 补 entity-engine 与 hook 单测 |
| 请求内解析耗时 | 请求变慢（最长约解析超时 30 秒） | 事务外执行不占连接；50 MB 上限与超时；超时置 FAILED（创建）或拒绝替换（D11） |
| 派生文档 id 随修订变化 | 前端缓存的旧 id 失效 | 只用列表当前 id；保存后失效相关查询 |
| 每次修订新增一份 `knowledge_source` 来源档案 | 文档库中积累不可见记录 | #13305 核实直传删除路径；无清理则登记改进意见（见"派生文档约定"） |
| D13 推荐方案下部分知识库内容过期 | 检索结果落后于资产 | 绑定状态与响应明确提示；有写权限者 `resync` 即可追平 |
| 409 冲突影响编辑体验 | 入库期间不能改描述或删除 | 文案提示；后续如需排队再评估 |
| 3D 本体类型进入同库文本文档抽取词表（AAF-131 已告知） | 同库文本文档重新抽取 | 默认绑定独立的 3D 场景知识库 |
| 子模型改动触发父模型重入库 | 整机有很多子模型时，逐个编辑子模型会让父模型反复重入库与计费 | 每次只重入库直接父模型；后续如需批量编辑再评估合并触发 |
| 父模型处理中或被并发修改时子模型保存 409 | 编辑子模型的体验受父模型入库影响 | 文案区分"父模型入库中"与"父模型已被修改" |
| 不同派生文档中同名 MODEL 实体未解析为同一实体 | AC-29 遍历断开 | #13314 先核实；不成立时停下转 architect |
| `IMPORTER_VERSION` 升 v2 | AAF-131 已有断言与 fingerprint 变化 | v20 未部署、开发库重建；同步修改清单列出受影响测试 |

## 需协调者处理

- 号段：在架构约束号段表登记 v600-v699 `module.asset`；EntityDef 种子用 `view/v111`，无需另行确认。
- 改写 AAF-131 tasks.md（口径见"替换清单"）；通知开发库因 v20 变更需重建。
- 需求文本改写（转 product，architect 不直接改 requirement.md）：
  - AC-08 第 1 个 Then 改为：`Then K 中出现一份派生文档，来源类型为 BUSINESS_OBJECT，来源键以 "asset-model:{A 的 stable_id}:" 开头`（D14）。
  - AC-08 末行改为：`And 该派生文档产生的结构事实证据均带属性 assetId = A 的 stable_id（在 PostgreSQL 事实证据中验证）`（D7）。
  - AC-14 末行改为：`And 不存在带 assetId = A 的 stable_id 的有效事实证据`（D7）。
  - AC-11 增加前置：`Given 管理员对知识库 K 有写权限`；建议新增场景"操作者对 K 无写权限时修改描述，K 中派生文档保持原内容并显示内容过期"（D13，人类确认后）。
  - "派生文档约定"中"图谱中 MODEL 实体的属性记录 assetId，回指资产"改为"派生文档的结构事实证据记录 assetId，回指资产"；来源键表述同 AC-08。
  - 字段表 `parse_status` 改为 `PARSED` / `FAILED`；业务规则"上传成功即创建资产（PENDING），随后解析"改为"上传校验通过后在请求内解析，解析完成后创建资产（PARSED 或 FAILED）"（M4、m5）。
- 人类确认 D13、D14（新增）与 D12 变更，连同 D1～D11 一并审核。
- 待 developer 核实后可能转来的跨模块事项：`DELETE /system/files` 对有引用文件的行为（M5）、直传删除是否清理 `knowledge_source` 记录（m6）。
- 父子关系（v0.3.0 新增）：
  - 人类审核 D16～D20（D15 方向已确认），审核前不开发父子关系部分；与父子无关的任务不受阻。
  - 需求文本微调（转 product）：开放问题 11、12 填入 D16～D20、D17 结论；"`mount_node` 须是父模型解析概要中存在的节点名"改为"须是父模型解析得到的部件或骨骼节点名"，并注明空变换节点不可作为挂载节点（D17）。
  - 接口签名变更需同步使用方：`GltfImporter` 组成重载与 `IMPORTER_VERSION` v2、`ModelStructure.nodeNames`；AAF-131 #13108 中对 `gltf-importer/v1` 的断言随之改为 v2（改 AAF-131 tasks 或在 #13108 dev-log 说明）。
  - 通用组件改动评估：EntityDef 关系字段新增可选 `excludeSelf`、自引用单选与清空提交 null（#13310，🔶）。
  - 父模型样本 P：确认由 tester 按"测试与守护"中的结构准备内嵌资源 glTF（含 `RobotMount` 网格节点），不引入外部模型文件；AC-24 示例中的节点名按样本对齐。
  - `asset_model.workspace_id NOT NULL` 与复合外键属于本表特有约束，无需改 BaseEntity；如 BaseEntity 在插入时才回填工作区导致约束失败，developer 停下转 architect。

## 实现偏差

> 以代码为准（12-09 核对）。上文已就地修正 DDL、DTO、REST 表、EntityDef 动作与权限码；下表汇总全部偏差，逐任务细节见 [dev-log](dev-log.md)。3D 场景读取资产相关的偏差见 [scene3d-from-asset-design.md](scene3d-from-asset-design.md#实现偏差)。

### 接口与视图

| 位置 | 设计 | 实际 |
|------|------|------|
| 动作端点 | `POST /api/asset/models/{id}/actions/reparse`、`/resync` | `POST /api/asset/models/actions/reparse`、`/actions/resync`，请求体 `AssetModelActionDTO {id}`；EntityDef 动作不替换路径中的 `{id}` |
| 乐观锁字段 | `AssetModelUpdateDTO.version` | `expectedVersion`，对齐实体引擎 `withExpectedVersion`；不等返回 409 `ASSET_MODEL_VERSION_CONFLICT` |
| 同步结果 | `AssetSyncResultVO(asset, skippedKnowledgeBaseIds, parentSyncs)` | 未建该类型；创建、更新、`reparse`、`resync` 均返回 `AssetModelVO`，跳过的知识库、父模型内容过期与解析失败不同步以 `warnings` 文案返回；删除仍返回 `Result<Void>`，父模型过期提示不随响应返回 |
| `AssetModelVO` 增字段 | — | `file`（`AssetModelFileVO`，表单回显）、`sceneConfig`、`boneCount`、`parent` 与 `knowledgeBases`（`ResourceRefDTO`，关系字段回显）、`syncStatus`（`AssetSyncStatus.summarize`）、`warnings` |
| 上传端点权限 | `asset:model:create` 或 `asset:model:update` | 表达式 `hasPermission(null,'asset:model:create') or hasPermission(null,'asset:model:update')` |
| 读取权限码 | `asset:model:query` | `asset:model:read` |
| 派生接口 | — | `KnowledgeDerivedDocumentApi` 增 `listByObjects(providerPrefix, objectIds)`，列表页按当前页一次查询汇总同步状态 |
| 关系选项 | — | `ResourceRefDTO` 增可选 `stableId`，知识库选项填写，供默认值按 stable_id 预选（AC-22）；知识库 `_options` 支持 `operation=UPDATE` 只列可写库 |

### 导入器与场景配置

| 位置 | 设计 | 实际 |
|------|------|------|
| `IMPORTER_VERSION` | `gltf-importer/v2` | `gltf-importer/v4`（v3：scene3d #S1 部件、材质句式变化；v4：蒙皮部件上级改按有效关节推算） |
| `ModelDisplayNames` | `(animations, expressions)` | `(parts, materials, animations, expressions)` |
| `ModelAssetProfile` | 末尾增 `expressionNames` | 另增 `partNodes`、`materialNames`（scene3d D23） |
| 显示名（D21） | `display_names` 列与 `displayNames` 字段 | 已删除，由 `scene_config` 取代（scene3d D22） |

### 框架与事务

- `BaseCrudService.requireDeclaredAuthorizationChanges`：具名更新比对授权属性时排除持久化托管字段 `version`、`updateBy`、`updateByType`（授权管线中的查询可能触发 Hibernate 自动 flush 写入这些字段，不是调用方修改），其余未声明的变化仍 WARN 列出字段并拒绝（FORBIDDEN）。这是 framework 通用行为，资产的具名更新、`reparse`、`resync` 受其影响。
- 文件引用：替换文件与删除时 `release` 在事务内执行（只删引用行并标记延期删除，不删存储对象，随事务回滚），与设计"提交后 release"不同。
- 创建阶段一先 `enforce(CREATE)` 与知识库 `requireWritable`，再解析，无权请求不付解析成本。
