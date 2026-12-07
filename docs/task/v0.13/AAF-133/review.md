---
level: Practice
layer: Model
purpose: AAF-133 3D 模型资产管理技术设计（design.md v0.1.0 / tasks.md v0.1.0）的独立评审
status: draft
version: 0.1.0
date: 2026-12-07
author: AI/architect（独立评审）
tags:
  - AAF-133
  - 设计评审
related:
  - requirement.md
  - design.md
  - tasks.md
changelog:
  - 2026-12-07 v0.1.0 | 首轮设计评审
---

# 评审报告：3D 模型资产管理技术设计（AAF-133）

审查者：AI/architect（独立评审，未参与设计编写）

评审对象：[design.md](design.md) v0.1.0、[tasks.md](tasks.md) v0.1.0，对照 [requirement.md](requirement.md) v1.0.0。

评审依据：[代码审查规范](../../../reference/dev/code-review-standard.md)（按设计适用的维度：规范合规、设计符合性、安全、对称性、性能、可测试性、禁重复）、[架构约束](../../../reference/dev/architecture-constraints.md)。

评审方式：只读设计与当前代码，未改 design/tasks/代码，未运行编译与测试，未做 git 操作。下文路径相对仓库根目录，行号为评审时读取的近似范围。

## 结论

**修改后通过**。

设计方向成立：资产为真理源、知识库经 `km/api` 接口单向依赖、派生内容由提供者拉取、复用入库管道与确定性抽取、不建绑定关系表，这些与需求和现有代码基本吻合。但"原地重入库"与任务队列的 inbox 去重冲突，按现设计实现后 AC-11、AC-15（已完成文档）、`reparse` 都不会生效，属于 blocker；另有 5 项 major 涉及权限边界、文件 ID 越权、AC 与设计不一致、长事务和通用上传字段复用。修复后由 architect 复审修改部分，再提交人类审核 D1～D12。

| 级别 | 数量 |
|------|------|
| blocker | 1 |
| major | 5 |
| minor | 9 |

质量门控（blocker=0 且 major≤2）当前不满足。

## 检查项

| 检查项 | 结果 |
|--------|------|
| 需求是否覆盖 | AC-01～AC-23 均有落点；AC-08、AC-14 的"MODEL 实体回指资产"与 D7 不一致（M3） |
| 设计与现有代码一致 | 大部分假设成立（见"关键假设核实"）；"原地 reprocess"与任务 inbox 冲突（B1） |
| 模块依赖方向 | 满足：asset → knowledge.api / system.file.api / framework；knowledge 不依赖 asset；framework 不依赖业务模块（仅配置键命名有越界味道，m2） |
| 跨业务包不访问 entity/repository | 满足：资产只调 `KnowledgeDerivedDocumentApi`，知识库只调 `KnowledgeDerivedSourceProvider` |
| 权限 | 预览凭知识库读权限的设计成立；派生文档维护接口缺少前缀与授权约束，重入库费用记到知识库所有者（M1）；更新时替换 fileId 未要求所有权校验（M2） |
| 禁兼容层 | 满足：直传 GLB、`asset_profile`、原文件接口、旧配置键直接删除，v20 直接修改 |
| 禁并行抽象 | 基本满足：复用 `uploadResource` 事务回调与 `revokeAndDeleteDocument`；但"原地重入库"偏离现有 BUSINESS_OBJECT"撤回旧文档 + 新建"的替换模式（B1）；通用上传字段需明确复用 `useFileUpload`（M5） |
| 不 broad refactor | 改动面较大但都在需求范围内；通用 EntityDef 上传字段、关系字段选项与管道签名已标 🔶，符合"协调者评估"要求 |
| 号段 | v600-v699 空闲且需协调者登记，设计处理正确；EntityDef 种子序号应直接写 v111（m1） |
| 测试分层 | developer `*Test`、tester `*AcceptanceTest` / `*.accept.test.tsx` 划分正确 |

## 关键假设核实

| 设计假设 | 核实结果 | 证据 |
|---------|---------|------|
| `uploadResource` 建档后在事务提交后入队、回滚清理文件 | 成立。`registerTransactionCallbacks` 在 afterCommit 入队、回滚时 `requestDeleteByKey`；无存储文件时 uploadedKeys 为空，回滚清理自然跳过，可供 `createDerived` 复用 | `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/knowledge/service/KnowledgeDocumentUploadService.java:105-190` |
| `revokeAndDeleteDocument` 清理分块、向量、事实、图投影并在执行租约内运行 | 成立。它本身不校验权限（`deleteDocument` 在外层校验 UPDATE），可作为 D6 系统撤回的基础；处理中时转 409 | `.../knowledge/service/KnowledgeBaseService.java:677-698`、`734-737` |
| 撤回后清理任务能处理 `file_path = NULL` | 成立。清理任务只在 filePath 非空时删存储对象 | `.../knowledge/service/KnowledgeDocumentCleanupQueueService.java:59-68` |
| `DocumentSourceApi.register` 接受 `sourceFileId = null` | 成立。`content == null` 分支直接 `setSourceFileId(command.sourceFileId())`，`doc_document.source_file_id` 可空。但该方法要求 `command.ownerId()` 等于当前操作者且有具体组织与工作区范围（见 m6） | `.../module/document/service/DocumentService.java:77-100`、`844-855`；`.../module/document/domain/Document.java:70-72` |
| 每个知识文档冻结来源版本都要求 `source_document_id` 非空 | 成立 | `.../knowledge/service/DocumentKnowledgeSourceVersionAdapter.java:26-37` |
| BUSINESS_OBJECT 现有用法只有"从文档库导入" | 成立。`LIBRARY_SOURCE_TYPE = "BUSINESS_OBJECT"`，来源键 `doc:{id}:v{version}`；更新时先撤回旧文档再新建（不是原地重入库） | `KnowledgeBaseService.java:114`、`782-833`（撤回旧文档在 `811-817`） |
| 唯一索引按知识库划分（D2） | 成立 | `apps/service/aaf-api/src/main/resources/db/migration/v20__knowledge_schema.sql` `uk_ai_knowledge_document_source_v20`（约 126-128 行）；`source_type` CHECK 含 `BUSINESS_OBJECT`（约 114-115 行） |
| `KnowledgePipelineService.process(kbId, docId, input, filename, guard)` 是唯一入口，导入在同一 try 内 | 成立。导入、freeze、`ensure`、fingerprint、beginRun 全在一个 try 中，抽出 `processImported` 可行 | `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework/engine/knowledge/pipeline/KnowledgePipelineService.java:90-262` |
| AAF-122 `ensure` 调用点、确定性抽取已提交 | 成立。结构化文档先 `ontologyRegistrationPort.ensure` 再读快照；`persistStructuredFacts` 走 `prepareDeterministic`、写入数不等即不可重试失败 | `KnowledgePipelineService.java:139-143`、`297-338`；`.../knowledge/graph/EntityExtractionService.java:133-145` |
| AAF-131 `GltfImporter`、`asset_profile` 已提交 | 成立。`GltfImporter.IMPORTER_VERSION = "gltf-importer/v1"`；`publish(RunContext, ModelAssetProfile)` 与 `assetProfile(structure)` 存在；`KnowledgeDocument.assetProfile` 为只读 JSONB 映射 | `.../knowledge/importer/GltfImporter.java:44-60`；`.../knowledge/trusted/TrustedKnowledgeStore.java:768-771`；`KnowledgePipelineService.java:172,228,272-275`；`.../knowledge/domain/KnowledgeDocument.java:108-115` |
| 三元组可携带 `assetId` 属性 | 可行，但落点是事实证据而非实体：`attributes` 写入 `ai_knowledge_fact_evidence.attributes`（见 M3） | `.../knowledge/graph/ExtractedTriple.java:20-45`；`EntityExtractionService.java:206-208`；`TrustedKnowledgeStore.java:702-724` |
| 文件引用计数 `retain/release`、`uploadCurrent(file, purpose, limits)`、`StoredFile.contentHash` | 成立 | `.../module/system/file/api/FileStoragePort.java:17-73`；`.../system/file/api/StoredFile.java:4-12` |
| EntityDef `upload` 字段未接入表单（D8） | 成立，且比设计描述更严重：`UploadInput` 丢弃 `value/onChange`，内部 `FieldUpload` 依赖 react-hook-form 的 `useFormContext`，而 EntityDef 字段适配器走 `FieldProps` 的 value/onChange。已有通用上传 hook `useFileUpload` 返回 `fileId/url/key`，并有 OSS 预签名直传分支（见 M5） | `apps/webui/src/features/entity-engine/components/fields/adapters.tsx:152-170`；`apps/webui/src/components/form/field-upload.tsx:47-75`；`apps/webui/src/lib/hooks/use-file-upload.ts:138-268`；`apps/webui/src/lib/hooks/use-form-file-upload.ts:49-130` |
| 关系字段已有 `writeKey` | 成立，设计复用同名属性合理 | `apps/webui/src/lib/types/entity/field.ts:120-132` |
| `TenantScope` 有工作区必填选项 | 成立：`WORKSPACE_REQUIRED` | `.../framework/crud/definition/TenantScope.java:5-10` |
| 3D 场景知识库 `...0302` 归属 | admin 个人组织、`workspace_id` 为空、`SYSTEM_PUBLIC`，所有者为 admin | `apps/service/aaf-api/src/main/resources/db/seed/v21__knowledge_seed.sql` 约 230-250 行 |
| 已有同类"业务对象 → 知识库"同步机制 | 未发现。`uploadResource` 唯一调用方是 `importFromDocuments`，`"BUSINESS_OBJECT"` 字面量只出现在知识库服务与检索契约中，新增派生接口不构成并行抽象 | `KnowledgeBaseService.java:819-828`；`.../knowledge/trusted/KnowledgeSearchContracts.java:53` |

## 问题列表

### blocker

#### B1 原地重入库被任务 inbox 去重吞掉

- **位置**：design「接口定义 · `KnowledgeDerivedDocumentApi.reprocess`」「业务流程 · 编辑」「重新解析与重新同步」；tasks #13305、#13306。
- **问题**：`reprocess` 把 COMPLETED 文档置 PENDING 后在提交后入队。知识文档处理任务 ID 是 `knowledge-document:{documentId}:{stableId}`，同一文档永远相同；任务经 `TaskInboxExecutor` 执行，inbox 中该 ID 已是 COMPLETED 时直接返回旧结果，不调用 handler。结果是文档永久停在 PENDING，派发恢复也只会重复投同一个 ID。受影响场景：AC-11（改描述、换文件）、`reparse` 后的重入库、AC-15 中已完成文档的 `resync`。FAILED 文档的重试不受影响，因为失败时 inbox 被 release 回 PENDING。代码注释已明确写出这一约束。
- **证据**：
  - `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/knowledge/service/KnowledgeDocumentQueueService.java:50-75`（注释"当前文档只存在一个处理代际；若未来支持原地重建，任务 ID 需加入 generation"）
  - `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework/task/queue/TaskInboxStateService.java:30-72`（已 COMPLETED 时 `InboxClaim.completed`）
  - `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework/task/queue/TaskInboxExecutor.java:22-38`
  - `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework/task/queue/TaskHandlerRegistrar.java:44-56`
  - 现有 BUSINESS_OBJECT 的替换模式是"撤回旧文档 + 新建"：`KnowledgeBaseService.java:811-828`
- **修改建议**：二选一，写入 ADR。
  - 推荐 A：`reprocess` 改为"撤回旧派生文档 + `ensure` 新建"，与 `importFromDocuments` 一致，新文档的 id 与 stable_id 天然产生新任务 ID，不动队列。代价是派生文档 id 变化：`list`、卡片概要、知识库侧预览按 `source_key` 解析而不是缓存 documentId；撤回与新建在同一事务，409 语义不变。
  - 备选 B：任务 ID 加入代际（如 `ingest_fence`），改动 `KnowledgeDocumentQueueService.taskId` 与派发恢复，属于知识库通用队列语义变更，需协调者评估。
  - 无论哪种，#13305 verify 增加"COMPLETED 文档重入库后实际重新执行管道"的单测（mock inbox 已完成场景）。

### major

#### M1 派生文档维护接口缺少前缀约束与授权，重入库费用转嫁给知识库所有者

- **位置**：design「接口定义 · `KnowledgeDerivedDocumentApi`」（`reprocess`、`rename`、`revoke`、`list` 只收 `sourceKey`）「权限模型」；D6。
- **问题**：
  - 这几个方法是 `km/api` 的公开接口，入参是任意 `sourceKey`，设计未要求它必须匹配已登记的 `KnowledgeDerivedSourceProvider` 前缀、`source_type` 必须是 BUSINESS_OBJECT。任何调用方都能据此改名、重入库或撤回文档库导入（`doc:{id}:v{n}`）等非派生文档，绕过 `deleteDocument` 的 UPDATE 校验。
  - D6 只论证了"撤回不要求写权限"。`reprocess`（改描述、换文件、`resync`、`reparse`）同样不校验写权限，而处理任务以知识库所有者身份运行，向量化与抽取费用记在知识库所有者名下。资产管理员失去某库写权限后仍能反复触发该库计费。需求"资产与知识库授权相互独立"没有覆盖这种情况。
- **证据**：`KnowledgeDocumentQueueService.java:91-100`（`runAsOwner(payload.ownerId())`，ownerId 为知识库所有者，见 `KnowledgeDocumentUploadService.java:150`）；`KnowledgeBaseService.java:677-681`（普通删除要求 UPDATE）；`KnowledgeBaseService.java:114` 与 `811-817`（文档库导入同为 BUSINESS_OBJECT）。
- **修改建议**：
  - 接口层强制：`sourceKey` 必须以某个已登记提供者的前缀开头且文档 `source_type = BUSINESS_OBJECT`，否则抛 BAD_REQUEST；`KnowledgeDerivedSourceRegistry` 负责判定。
  - 对 `reprocess` 新增决策 D13 交人类确认：推荐"仅对当前操作者仍可写的知识库重入库，不可写的库保留旧内容并在绑定状态中标记'内容过期'"；备选"系统执行并记审计"。`resync` 文案同步说明。
  - 撤回（D6）保留系统执行，但审计记录写明操作者、资产 stable_id、知识库与原因。

#### M2 更新时替换 fileId 未要求所有权与文件头校验

- **位置**：design「业务流程 · 上传与创建」第 1 步只针对创建；「编辑」表"替换文件"行；`AssetModelUpdateDTO.fileId`；tasks #13304。
- **问题**：创建时要求 `requireCurrentOwner(fileId)` 并校验 MIME，更新替换文件时设计没有同等要求。若遗漏，持有 `asset:model:update` 的用户可提交任意 `sys_file.id`，再经 `GET /api/asset/models/{id}/file` 或知识库侧预览读出他人文件，属于越权读取。另外只校验"MIME 属于 AssetModelFormat"相当于信任上传时的声明值；OSS 预签名直传等路径登记的 MIME 不一定经过 `DocumentMagicBytes` 校验。
- **证据**：`FileStoragePort.java:41-45`（`requireCurrentOwner` 需调用方主动使用）；`apps/webui/src/lib/hooks/use-file-upload.ts` 约 236-260 行（OSS 模式另走预签名上传）。
- **修改建议**：创建与替换共用一个 `resolveModelFile(fileId)`：`requireCurrentOwner` → MIME 属于 `AssetModelFormat` → 打开存储对象重新读取文件头做 `DocumentMagicBytes.matches`（GLB 只读 12 字节）。#13304 verify 增加"替换为他人 fileId 被拒""MIME 合法但文件头伪造被拒"。

#### M3 D7 回指落在事实证据上，与 AC-08、AC-14 不一致

- **位置**：design D7、「派生内容生成」第 4 步；requirement AC-08（"图谱中 MODEL 实体 RobotExpressive 回指资产 A"）、AC-14（"图谱中不再存在回指 A 的 MODEL 实体"）、派生文档约定（"MODEL 实体的属性记录 assetId"）。
- **问题**：三元组 `attributes` 写入 `ai_knowledge_fact_evidence.attributes`，是"某条证据断言"的属性，不是实体属性。D7 的理由（实体跨文档共享）成立，但需求按实体表述，tester 无法按原 AC 验收。设计也未核实 Neo4j 投影是否携带证据属性，AC 中"图谱中"无法确定指 PostgreSQL 还是 Neo4j。按规范，下游与上游矛盾必须向上游反馈，不能自行偏离。
- **证据**：`TrustedKnowledgeStore.java:702-724`（`INSERT INTO ai_knowledge_fact_evidence ... attributes`）；`EntityExtractionService.java:206-208`（`FactAssertion(..., triple.attributes())`）。
- **修改建议**：在 design「需人类确认的决策」中把 D7 标为"需改写需求"，由协调者转 product 改写 AC-08、AC-14，例如"该派生文档的结构事实证据均带 `assetId = A.stable_id`""撤回后不存在带该 `assetId` 的有效证据"，并写明验证位置（PostgreSQL 事实表）。若需要在 Neo4j 中可见，补充投影是否携带证据属性的核实结论。

#### M4 同步解析放在数据库事务内

- **位置**：design「业务流程 · 上传与创建」"事务内：…4. 同步解析"；「编辑」替换文件"先解析新文件"；`reparse`；D12。
- **问题**：解析读取最多 50 MB 文件、默认超时 30 秒，期间事务一直持有数据库连接，之后还要 `register`、`ensure`、`revoke` 与执行租约。并发上传时容易耗尽连接池，也延长了 `asset_model` 与知识文档行锁时间。
- **证据**：`apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework/engine/knowledge/importer/DocumentImportLimits.java:22-28`（`parseTimeoutMillis` 默认 30_000、`maxModelBytes` 50 MB）。
- **修改建议**：拆成两段。文件已在 `files` 端点落库，先在事务外按 fileId 完成所有权校验与解析，得到 `ImportResult` 与 profile；再开短事务写资产、`retain`、`requireWritable`、`ensure`。替换文件与 `reparse` 同样处理。事务内只做数据库写与租约内的撤回。若保留 PENDING/PARSING 状态，说明它们何时可见（见 m5）。

#### M5 通用上传字段补齐方案未明确复用 `useFileUpload`，且未处理 OSS 直传与远端删除

- **位置**：design「管理后台 EntityDef · 需要通用能力补齐」、D8；tasks #13310。
- **问题**：
  - 现有通用上传链路是 `useFileUpload`（`POST /system/files/upload`，返回 `fileId/url/key`）与 `useFormFileUpload`（绑定 react-hook-form，写入 url）。`UploadInput` 包了依赖 `useFormContext` 的 `FieldUpload`，与 EntityDef 的 value/onChange 不匹配。设计只说"增加 `uploadEndpoint`、`writeKey`"，没说在哪一层扩展，容易出现第三套上传实现（并行抽象）。
  - `NEXT_PUBLIC_UPLOAD_MODE=oss` 时 `useFileUpload` 改走预签名直传，不经过后端端点，资产上传的大小先判与文件头校验会被绕过。
  - `useFormFileUpload` 在替换和删除时会调用 `DELETE /system/files?key=` 删除旧文件。编辑资产时如果沿用这套逻辑，可能删除正在被 `asset_model` 引用的文件。
- **证据**：`adapters.tsx:152-170`；`field-upload.tsx:47-75`；`use-file-upload.ts:138-268`；`use-form-file-upload.ts:62-75`、约 104-112 行。
- **修改建议**：在 design 写明：`useFileUpload` 增加可选 `endpoint` 参数，指定时强制走后端 multipart、不走 OSS 分支；`UploadInput` 直接用 `useFileUpload` 并通过 `onChange` 写 `writeKey` 对应的值（fileId），不再包 `FieldUpload`；EntityDef 上传字段不调用远端删除，未引用文件交给文件模块处理。`AssetModelFileVO` 对齐 `UploadResult`（至少返回 `fileId`、文件名、大小）。#13310 verify 增加"OSS 模式下指定 endpoint 仍走后端""替换文件不删除旧文件"。

### minor

| # | 位置 | 问题 | 证据 | 修改建议 |
|---|------|------|------|---------|
| m1 | design「号段与迁移文件」`v1NN__asset_entity_def.sql`；#13301 | 已知 EntityDef 种子下一个空闲号为 v111，设计仍写 v1NN 待定；v600 号段空闲（v500 已登记 memoir 但无文件），推荐 v600 正确 | `docs/reference/dev/architecture-constraints.md`「数据库迁移版本号规划」号段表 | 直接写 `view/v111__asset_entity_def.sql`；#13301 只需登记 v600-v699 |
| m2 | design「框架（kn）改动」`DocumentImportLimits` 占位符改为 `aaf.asset.model-max-size-bytes` | aaf-framework 的配置引用业务模块命名的键，违背"framework 不感知业务模块"的方向（非编译依赖，但语义越界） | `DocumentImportLimits.java:7-12` | 保留框架中性键（如 `aaf.knowledge.document-import.max-model-bytes`），资产上传读取同一个键；或改为 `aaf.model-import.max-bytes` 等中性名 |
| m3 | design「失败与冲突」"入队失败…文档停在 PENDING，可 resync" | 与 `reprocess` 只处理 COMPLETED/FAILED 的定义矛盾；PENDING 文档实际由派发恢复重投 | `.../knowledge/service/KnowledgeDocumentDispatchRecovery.java` | 改为"由现有派发恢复重新入队"，`reprocess` 对 PENDING 文档幂等返回 |
| m4 | design「派生文档约定」`source_document_id` 行；#13305 | `register` 要求 `ownerId` 等于当前操作者且有具体组织与工作区；设计未写 ownerId 取值。若误传知识库所有者，非所有者绑定 0302 库（所有者 admin）时会 FORBIDDEN | `DocumentService.java:77-81`、`844-855` | 明确 `ownerId = 当前操作者`（与直传 `sourceFile.uploaderId()` 一致）；#13305 的核实项改为"null 文件 ID 已核实可用"，并补此条 |
| m5 | design `asset_model.parse_status` CHECK；D12 | 解析同步且（按现设计）在事务内，PENDING/PARSING 对外不可见，属于无用状态 | — | M4 修复后如 PARSING 仍不可见，删除 PENDING/PARSING 与字典项；否则说明可见时机 |
| m6 | design「派生文档约定」、撤回流程 | 每个派生文档 `register` 一份 `knowledge_source` 文档库记录，撤回时清理任务只删存储文件，不删该记录；按 B1 方案 A 每次重入库还会再多一份 | `KnowledgeDocumentCleanupQueueService.java:59-68` | 作为已知限制写入 design，或撤回时一并软删该来源文档（需 document 模块接口，协调者评估） |
| m7 | design `KnowledgeDerivedDocumentApi.list/reprocess/rename`（按 sourceKey 跨知识库查询） | 需要新的仓储方法；现有唯一索引以 `knowledge_base_id` 开头，跨库按 `source_key` 查询用不上 | v20 `uk_ai_knowledge_document_source_v20`；`KnowledgeDocumentRepository.java:39-43` | 写明新增 `findBySourceTypeAndSourceKeyAndDeletedFalse`，并在 v20 补部分索引 `(source_type, source_key) WHERE deleted = FALSE AND source_key IS NOT NULL` |
| m8 | design `AssetKnowledgeController` 知识库侧预览与概要 | 0302 库为 SYSTEM_PUBLIC，其他组织用户也可读；读取资产时须忽略组织过滤（`orgFilter`），设计只对派生来源写了 `OrgContext.runIgnoring` | `apps/service/aaf-common/src/main/java/com/xuejiai/aaf/common/model/BaseEntity.java:40-58`；v21 约 230-250 行 | 写明 `requireReadable` 通过后按 stable_id 忽略租户读取资产，响应只含预览所需字段；#13307 verify 增加跨组织读者用例 |
| m9 | design「权限模型」`v601__asset_seed.sql` | 只列权限码与菜单，未写授予哪些角色；知识库种子按角色逐一授予 | `v21__knowledge_seed.sql:9-70` | 明确 `asset:model:*` 授予的角色（建议与知识库写权限一致：member、org_admin、admin、super_admin），user/guest 是否给 query |

## 对称性检查

| # | 检查项 | 结论 |
|---|--------|------|
| 1 | 生产者 vs 消费者 | 不对称：重入库入队后消费者因 inbox 去重不执行（B1） |
| 2 | 创建 vs 删除 | 派生文档 ensure/revoke 对称；来源文档库记录只建不删（m6） |
| 3 | 加密 vs 解密 | 不涉及 |
| 4 | 事务开启 vs 提交/回滚 | 回滚清理沿用 `registerTransactionCallbacks`；长事务问题见 M4 |
| 5 | 监听器注册 vs 注销 | 不涉及 |
| 6 | 资源申请 vs 释放 | `retain` / 提交后 `release` 对称；未建资产的上传文件依赖文件模块无引用处理（设计已列为已知限制） |
| 7 | 状态变更 vs 通知 | 沿用知识文档处理事件；资产侧无事件，可接受 |
| 8 | 认证 vs 鉴权 | 预览校验知识库读权限 + 来源键前缀，成立；维护接口缺授权约束（M1）；替换 fileId 缺所有权校验（M2） |
| 9 | 成功路径 vs 错误路径 | 替换失败保留原文件（D11）、同步失败不影响资产，对称 |
| 10 | 入队 vs 出队 | 同 #1 |
| 11 | 缓存写入 vs 失效 | 前端 TanStack Query：资产保存后需失效知识库文档列表与概要查询，交 #13312/#13313 落实 |
| 12 | 前端乐观更新 vs 回滚 | 设计未用乐观更新 |
| 13 | 已有模式 vs 新建抽象 | 重入库偏离现有替换模式（B1）；上传字段需复用 `useFileUpload`（M5） |

## 其他观察（不计入问题）

- D3 与 D10 叠加：同一知识库中两个 glTF 标题相同的资产会共用 `{模型名}/{节点名}` 实体，事实按证据分别回指各自 `assetId`，撤回一个不影响另一个。行为正确，建议在 D3 风险栏补一句。
- `GltfImporter` 仍登记在 `ImporterFactory`，知识库已无文件入口送入 glb，开发库重建后不会残留旧文档，可接受。
- 派生文档 `source_uri` 为空时，检索引用的来源链接展示需由 #13313 确认不报错。

## 修复后复审范围

只复审 B1、M1～M5 涉及的 design 章节与 tasks 的 verify 项，以及 m1～m9 的文字修订。复审通过后再提交人类审核 D1～D12（含新增 D13）。

## 修订响应

修订人：AI/architect（设计编写方），12-07。修订后版本：design.md v0.2.0、tasks.md v0.2.0。未改 requirement.md 与 `docs/reference/`，需求文本改写列入 design「需协调者处理」。

| 问题 | 处理方式 | 位置 |
|------|---------|------|
| B1 | 采纳选项 A：删除 `reprocess`；来源键带修订号 `asset-model:{stable_id}:r{N}`，内容变化时修订加一，`ensure` 撤回该库旧修订文档并新建，与 `importFromDocuments` 同一模式，新文档天然产生新任务 ID；不改任务队列与任务 ID 规则；新增 D14；补 inbox 已 COMPLETED 场景单测 | design「现状要点」「接口定义 · 知识库对外接口」「编辑」「重新解析与重新同步」「失败与冲突」「测试与守护」D14、ADR；tasks #13305、#13306 |
| M1 | 接口文档与 `KnowledgeDerivedSourceRegistry` 限定只处理已登记提供者前缀的 BUSINESS_OBJECT 文档，未登记前缀与 `doc:` 抛 BAD_REQUEST；`ensure` 内再校验 UPDATE；新增 `filterWritable`；重入库费用问题新增 D13（推荐只重建可写知识库、其余标"内容过期"，备选系统执行或改计费主体）；D6 收窄为不计费的改名与撤回并写明审计字段 | design「模块依赖方向」「接口定义」「权限模型」D6、D13；tasks #13305、#13306 |
| M2 | 新增 `resolveModelFile(fileId)`，创建与替换共用：`requireCurrentOwner` → 大小与 MIME → 重读存储对象文件头 → content_hash | design「业务流程 · 模型文件校验」「权限模型」ADR；tasks #13303 |
| M3 | 推荐回指保留在事实证据 `attributes.assetId`（D7 标"需改写需求"），给出 AC-08、AC-14 与派生文档约定的替换文本并写明在 PostgreSQL 验证；Neo4j 投影是否携带证据属性列为 #13314 核实项 | design D7、「需协调者处理」「测试与守护」；tasks #13301、#13314、#13316 |
| M4 | 创建、替换、`reparse`、`resync` 改为"阶段一事务外校验与解析 → 阶段二短事务写入"；更新带乐观锁版本，冲突 409 | design「上传与创建」「编辑」「重新解析与重新同步」「失败与冲突」D12；`AssetModelUpdateDTO.version`；tasks #13304 |
| M5 | `useFileUpload` 增可选 `endpoint`（指定时跳过 OSS 直传）；`UploadInput` 直接用它并经 `onChange` 写 `writeKey`；不调用远端删除，旧文件由资产服务提交后 release；后端 `resolveModelFile` 重读文件头兜底 OSS 直传；`DELETE /system/files` 对有引用文件的行为列为核实项 | design「管理后台 EntityDef · 需要通用能力补齐」D8、「同步修改清单」；tasks #13303、#13310 |
| m1 | EntityDef 种子定为 `view/v111__asset_entity_def.sql`；#13301 只登记 v600-v699 | design「号段与迁移文件」D9；tasks #13301、#13311 |
| m2 | 删除业务命名键 `aaf.knowledge.model-max-size-bytes`，只用 `DocumentImportLimits` 自身的中性键 `aaf.knowledge.document-import.max-model-bytes`，资产模块注入同一配置 | design「框架（kn）改动」「替换清单」ADR；tasks #13303 |
| m3 | 入队失败的 PENDING 文档改为由 `KnowledgeDocumentDispatchRecovery` 重投；`ensure` 对同修订 PENDING 文档幂等 | design「失败与冲突」「编辑 · 幂等口径」 |
| m4 | 明确 `register` 的 `ownerId=当前操作者`，组织与工作区取当前上下文；补"非所有者绑定 0302 成功"单测 | design「派生文档约定」；tasks #13305 |
| m5 | 删除 `PENDING`/`PARSING`，`parse_status` 只保留 PARSED/FAILED，字典同步；需求文本改写列入协调者事项 | design DDL 与说明、「需协调者处理」；tasks #13302、#13311 |
| m6 | 列为已知风险；#13305 先核实直传删除是否清理 `knowledge_source` 记录，有则复用，无则登记改进意见，本故事不新增 document 模块接口（避免任务外跨模块改动） | design「派生文档约定 · 来源档案清理」「风险」；tasks #13305 |
| m7 | 新增仓储方法 `findBySourceTypeAndSourceKeyStartingWithAndDeletedFalse` 与 v20 部分索引 `(source_type, source_key text_pattern_ops)`，在 `OrgContext.runIgnoring` 内调用 | design「v20 新增索引」「知识库模块改动」；tasks #13305 |
| m8 | `requireReadable` 通过后忽略租户按 stable_id 读资产，响应只含预览字段；同时删除派生来源的同组织校验（公共 0302 库与资产不同组织时必然失败，设计自查发现） | design「派生来源接口」「权限模型」；tasks #13306、#13307 |
| m9 | `asset:model:*` 授予 member、org_admin、admin、super_admin；user、guest 不授予 | design「权限模型」；tasks #13302 |
| 其他观察 | D3 补同名 glTF 共用实体的风险说明；派生文档 `source_uri` 为空的展示交 #13313 确认 | design D3；tasks #13313 |
