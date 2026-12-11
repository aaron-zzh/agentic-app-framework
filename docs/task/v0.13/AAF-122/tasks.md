---
level: Practice
layer: Model
purpose: AAF-122 知识图谱领域本体与实例双层抽取的技术任务拆分、依赖、验证标准与评审状态
status: draft
version: 0.2.0
date: 2026-12-06
author: AI/architect
review_status: 12-06 人类已审核通过 design v0.2.0（D1～D16 按推荐）
changelog:
  - 2026-12-06 v0.2.0 | 随 design v0.2.0 刷新：契约改 v9；#12206 定义 ChunkFacts 最终形态与 ExtractionOrigin；#12207 改为管道读快照后传入 beginRun，发布后投递移到 #12210/#12212；#12213 保留 predicate 显示名、修正 currentFactIds；#12222 补齐范围、依赖（#12209、#12210）与验证；增加 M0 补跑测试门禁
  - 2026-11-07 v0.1.0 | 初版
tags:
  - AAF-122
related:
  - ./requirement.md
  - ./design.md
  - ./dev-log.md
---

# 技术任务：知识图谱领域本体与实例双层抽取（AAF-122）

> 需求：[requirement.md](./requirement.md)
> 设计：[design.md](./design.md)（12-06 人类已审核通过）
> 负责人：architect 拆分 | 创建：11-07 | 刷新：12-06

## 约定

- 表结构直接修改现有文件：`v20__knowledge_schema.sql`（migration）、`v12__init_seed_data.sql`（seed）、`view/v108__knowledge_entity_def.sql`（EntityDef seed）。不新增 SQL 文件。AAF-131 的 `asset_profile` 列在本故事 v20 改动合入之后再加。
- 单测只写下列"必要单测"，不为 DTO、Controller 转发、SQL 拼装补单测。SQL 与跨组件行为由 #12218 验收测试覆盖。
- 单个任务不要求跑 check。里程碑合入或开 PR 前运行一次 `pnpm check:affected`（红线门禁）。
- **开工门禁**：M0 四个任务均未编译运行。#12204 开始前先跑 `pnpm nx test service`，失败则先修 M0，不带着红灯进入 M1。
- 契约版本：以开工时 main 上 `EntityExtractionPrompt.OUTPUT_CONTRACT_VERSION` 为基准顺延一版。12-06 代码为 `knowledge-fact-schema-v8`，本故事目标为 v9。
- 路径前缀：`fw/` = `apps/service/aaf-framework/src/main/java/com/xuejiai/aaf/framework/engine/knowledge/`，`api/` = `apps/service/aaf-api/src/main/java/com/xuejiai/aaf/module/knowledge/`，`res/` = `apps/service/aaf-api/src/main/resources/db/`。
- 🔶 表示 ≥5 文件或接口签名变更，开始前由协调者确认范围。

## 任务列表

### M0 先行小改进（已完成）

1. ✅ #12201 精确别名匹配加类型一致条件 - developer-service
   verify: AC-17、AC-18；`IncrementalEntityResolverTest` 覆盖（未编译运行，见 dev-log，合入前补跑 `pnpm nx test service`）
2. ✅ #12202 LITERAL 只允许短值，契约升 `knowledge-fact-schema-v6` - developer-service
   verify: AC-19、AC-20；`EntityExtractionServiceTest` 覆盖（同上）
3. ✅ #12220 图谱检索降噪：直接命中只按实体名、单字名不命中、截断前按相关性排序 - 协调者
   verify: `KnowledgeGraphProjectionServiceTest` 断言已同步（未编译运行，同上）
4. ✅ #12221 predicate 规范化提示词，情态移入 `attributes.modality`，契约升 `knowledge-fact-schema-v7` - 协调者
   verify: 只改提示词常量，需重新入库后观察 predicate 分布（未编译运行，同上）。注：12-06 代码已是 v8（objectKind 判定规则后续又升了一版），本故事从 v8 顺延到 v9

### M1 本体数据模型与默认本体

3. ✅ #12203 预研：百炼 strict JSON Schema 大枚举可用性 - 协调者 12-06（结论见 dev-log）
   - 范围：用 qwen 实际模型，在 enum 为 100 / 200 / 400 个值、含可空字段与根 `candidates` 数组的 v9 草案 schema 下，测试是否接受、延迟与错误信息；再抽样 3 篇医疗/养老文档，观察注入本体后模型复用已有类型的倾向
   - 涉及文件：不进入代码库；结论写入 `dev-log.md`，必要时由协调者调整 design.md 的容量默认值
   - 依赖：无（可在设计审核期间进行）
   - 验证：dev-log 记录实测上限、建议容量值、样本观察结论
   - 负责：developer-service | 风险：🟢

4. ✅ #12204 🔶 v20 本体表、实例表改列、默认本体触发器；v12 归一提示词种子
   - 范围：
     - v20 新增 11 张本体表（design"本体层新表"），`trigger_type` 含 `SYSTEM_REGISTERED`，项与同义词 `source` 含 `SYSTEM`。
     - 改 `ai_knowledge_ingest_run`、`ai_knowledge_entity`、`ai_knowledge_fact`、`ai_knowledge_fact_evidence` 四张表的列与约束（含 `ingest_run.ontology_version_id` 复合外键、`fact` 已归类部分索引）。
     - 新增 `init_ai_knowledge_ontology_v20()` 触发器，内容为 12 个默认类型及版本 1 快照；不写本体向量。
     - v12 修改 `aaf.knowledge.fact-extraction.user/system`（`{ontology}` 占位与数据声明）。
     - v12 新增 `aaf.knowledge.ontology-normalization.system/user`，照 `aaf.knowledge.entity-resolution.*` 归入 KNOWLEDGE 分类。
   - 涉及文件：`res/migration/v20__knowledge_schema.sql`、`res/seed/v12__init_seed_data.sql`
   - 依赖：design 审核通过；M0 开工门禁
   - 验证：AC-01、AC-02 的数据前提；本地重建库后 Flyway 全部执行成功，种子直插的知识库（v21、v402，含 AAF-130 新增的"3D 场景资产"）都得到版本 1（由 #12218 验收覆盖，本任务不写单测）
   - 负责：developer-service | 风险：🔴（schema）

5. ✅ #12205 本体快照、存储与层级校验
   - 范围：
     - `OntologySnapshot` / `EntityTypeDef` / `RelationTypeDef`。
     - `OntologyStore`：`currentSnapshot(kbId)`、`snapshot(versionId)`、按项表生成新版本（同事务切换 ACTIVE 与指针，演进、提案、片段登记共用）、本体行 `FOR UPDATE`、项变更、同义词、候选、支持行、提案行、回填行、本体向量的 JDBC 访问。
     - `OntologyHierarchy`，负责成环、深度 ≤ 3、子树深度、OTHER 保护等校验。
     - `OntologyProperties`（`aaf.knowledge.ontology.*` 与 `application.yml` 默认值）。
   - 涉及文件：`fw/ontology/` 下新增约 6 个类，`application.yml`
   - 依赖：#12204
   - 验证：必要单测 `OntologyHierarchyTest`（成环、超深、改挂子树、OTHER 作父类型被拒）；`OntologySnapshotTest`（`withDescendants`、`isSubtypeOf`、快照 JSON 规范化后摘要稳定、不同 versionNo 摘要不同）
   - 负责：developer-service | 风险：🟡

### M2 抽取注入与候选

6. ✅ #12206 🔶 抽取契约按本体构建，契约升 v9（删除静态路径）
   - 范围：
     - 新增 `ExtractionContract.forOntology(snapshot)`，生成 schema、指令（`BASE_INSTRUCTIONS` = v8 指令去掉类型清单，保留 #12202、#12221 规则）、词表块（截断与转义）。
     - `EntityExtractionPrompt` 删除 `ENTITY_TYPES`、`OUTPUT_SCHEMA`、`buildOutputSchema`、`normalizeEntityType` 与类型清单，`OUTPUT_CONTRACT_VERSION` 改为 `knowledge-fact-schema-v9`。
     - 删除 `ExtractedEntityType`。`ExtractedTriple` 增加 `relation` 与三个候选引用字段，`subjectType` 改为 String，紧凑构造器去掉 `normalizeEntityType`；`ExtractedFacts` 增加 `candidates`。
     - 新增 `ExtractedCandidate`、`ExtractionOrigin`；`ChunkFacts` 提升为独立类型 `(context, origin, facts, candidates)`，本任务中 origin 恒为 LLM。
     - `EntityExtractionService.extract(RunContext, FocusContext, Runnable)` 签名不变，改从 `RunContext` 取契约；`meteredInput` 改用 schema 与指令摘要；user prompt 替换 `{ontology}`。
     - 候选证据校验（复用 `locateEvidence` / `validateFocusEvidence`）、候选上限 20、候选引用清理、事实类型与关系编码复核。
     - `KnowledgePipelineService.extractFacts/extractChunk` 跟随 `ChunkFacts` 改名。
   - 涉及文件：`fw/graph/EntityExtractionPrompt.java`、`ExtractionContract.java`（新）、`ExtractionOrigin.java`（新）、`ChunkFacts.java`（新）、`ExtractedTriple.java`、`ExtractedCandidate.java`（新）、`ExtractedFacts.java`、`ExtractedEntityType.java`（删）、`EntityExtractionService.java`、`fw/pipeline/KnowledgePipelineService.java`、`EntityExtractionServiceTest.java`
   - 依赖：#12205
   - 验证：AC-03、AC-04、AC-05（enum 只含生效项）、AC-09、AC-19、AC-20（回归）、AC-23；必要单测：
     - `ExtractionContractTest`：
       - enum 与快照一致。
       - 同一快照的 schema 摘要稳定。
       - 词表块中的 `</ONTOLOGY>`、控制字符被转义或去除。
       - 超长名称被截断。
       - 指令包含 #12221 的 predicate 规则与 #12202 的 LITERAL 规则。
     - 更新 `EntityExtractionServiceTest`：
       - 候选证据不在 FOCUS 时丢弃候选，事实正常。
       - 无事实引用的候选被丢弃。
       - 非法 code 生成哈希编码。
       - 类型编码不在快照中的事实被丢弃，同块其他事实保留。
   - 负责：developer-service | 风险：🔴（输出契约，接口签名变更）

7. ✅ #12207 🔶 run 冻结本体版本，fingerprint 与配置加载
   - 范围：
     - `KnowledgePipelineService.process`：fingerprint 前调用 `OntologyStore.currentSnapshot` 与 `ExtractionContract.forOntology`；fingerprint 中 `sha256(OUTPUT_INSTRUCTIONS)` 换为 `contract.instructionsDigest()`，追加快照摘要、schema 摘要、归一提示词摘要、归一契约版本、归一配置摘要。
     - `TrustedKnowledgeStore.beginRun` 增加 `snapshot, contract` 参数，**直接使用传入快照**写入 run 新列，不再读取当前版本；`findRun` 复用时按 `ontology_version_id` 加载快照并断言与传入版本一致。
     - `RunContext` 追加 `ontology`、`extractionContract` 与归一提示词字段。
     - `KnowledgeIngestConfigurationService.resolve()` 加载归一提示词，`Snapshot` 增加 `ontologyNormalizationPromptPairDigest()`。
     - 发布后投递不在本任务：EVOLVE 投递随 #12210、追平回填登记随 #12212 提交，避免投递没有处理器的任务。
   - 涉及文件：`fw/pipeline/KnowledgePipelineService.java`、`fw/trusted/TrustedKnowledgeStore.java`、`KnowledgeIngestConfigurationService.java`、`KnowledgePipelineServiceTest.java`、`TrustedKnowledgeStoreRunTest.java`、`KnowledgeIngestConfigurationServiceTest.java`
   - 依赖：#12206
   - 验证：AC-21（run 与断言的版本来源）、AC-22；更新 `KnowledgePipelineServiceTest`：本体版本不同则 fingerprint 不同，`beginRun` 收到的快照与计算 fingerprint 的快照为同一对象；更新 `TrustedKnowledgeStoreRunTest`：复用已有 run 时按 run 的版本加载快照
   - 负责：developer-service | 风险：🔴（接口签名变更）

8. ✅ #12208 候选归一
   - 范围：
     - `OntologyCandidateNormalizer.normalizeAll(RunContext, List<ExtractedCandidate>, Runnable)`：规范化、精确与同义词匹配、向量召回（同一批量调用补齐缺失的本体项向量）、批量模型判断（SAME / SUSPECT / NEW）、REJECTED 处理、同义词登记（AUTO_MAP、反向写法）；整批判断失败按 NEW 处理。
     - 新增 `OntologyNormalizationPrompt` 与 `OntologyMappingDecision`；判断调用用 `DashScopeStructuredOutputClient`，与 `IncrementalEntityResolver.invokeBatch` 同构。
     - `KnowledgeAiMeter.invokeOntologyNormalization`，与 `invokeEntityResolution` 同构，stage 为 `knowledge-ontology-normalization`。
   - 涉及文件：`fw/ontology/OntologyCandidateNormalizer.java`、`OntologyNormalizationPrompt.java`、`OntologyMappingDecision.java`（新）、`fw/trusted/KnowledgeAiMeter.java`、`OntologyStore.java`
   - 依赖：#12205、#12207
   - 验证：AC-04、AC-07；必要单测 `OntologyCandidateNormalizerTest`：
     - 精确命中生效项。
     - 命中同义词；同义词指向快照外的项时按未命中处理。
     - 距离 ≤ 0.08 直接映射。
     - 判断区间送模型，且每批 ≤ 20。
     - SUSPECT 记录疑似目标。
     - REJECTED 不计数。
     - 模型返回越界 key 被拒。
     - 缺向量的生效项与候选在同一次批量调用中向量化。
   - 负责：developer-service | 风险：🟡

9. ✅ #12209 🔶 实例写入改造：类型 ID、关系归一、约束校验、版本记录
   - 范围：
     - `EntityExtractionService.persist` 的顺序改为：候选归一 → 实体消歧 → 方向规范化（反向同义词、对称排序）→ 约束校验 → 写入；返回被接受的三元组数（约束丢弃不计入）。
     - `IncrementalEntityResolver`：`EntityMention(name, entityTypeId, entityTypeCode, description, typeCandidateId, origin)`、`MentionKey(entityTypeId, normalizedAlias)`，删除 `DEFAULT_ENTITY_TYPE`；`TrustedKnowledgeStore.findExactEntities/findEntityCandidates/createOrAliasEntity` 改用 `entity_type_id`，删除 `NORMALIZED_ENTITY_TYPE_SQL`；`EntityCandidate` 改为类型 ID 与编码。
     - `TrustedKnowledgeStore` 与 `KnowledgePipelineService` 的 `NORMALIZATION_VERSION` 同步升 `v2`；`entity_key`、`fact_key` 按 design 新公式。
     - `persistFact/persistLiteralFact` 写入 `relation_type_id` / `classification` / `predicate_text` / `relation_candidate_id`；断言写入 `raw_predicate`、`ontology_version_id`。
     - 写入候选支持行。
   - 涉及文件：`fw/graph/EntityExtractionService.java`、`fw/trusted/IncrementalEntityResolver.java`、`TrustedKnowledgeStore.java`、`fw/pipeline/KnowledgePipelineService.java`、`IncrementalEntityResolverTest.java`、`EntityExtractionServiceTest.java`，新增 `fw/ontology/FactRelationNormalizer.java`
   - 依赖：#12208
   - 验证：AC-07、AC-08、AC-17、AC-18（回归）、AC-21；必要单测：
     - `FactRelationNormalizerTest`：
       - 后代类型满足约束。
       - 违反约束被拒，同批其他事实保留。
       - LITERAL 客体需要 `allowsLiteralObject`。
       - 反向写法交换主客体。
       - 对称关系排序后 fact_key 相同。
     - 更新 `IncrementalEntityResolverTest` 签名，保留同名不同类型分开的断言
   - 负责：developer-service | 风险：🔴（≥5 文件，接口签名变更）

### M3 自动生效与提案

10. ✅ #12210 本体演进任务：计数、自动生效、过期、系统合并提案
    - 范围：
      - `OntologyEvolutionService`：锁本体行；SQL 聚合 `d.active_run_id` 下的支持数与文档数；按阈值与小库规则生效；容量上限写 `blocked_reason`；EXPIRED 判定与复活；编码冲突保护（已有同编码 ACTIVE 项则候选 MAPPED，非生效则用哈希编码）；一次演进生成一个新版本；为带 `suspect_target_id` 的新项生成 SYSTEM 合并提案；登记回填。不写本体向量。
      - aaf-api 的 `KNOWLEDGE_ONTOLOGY_EVOLVE` 任务处理器。
      - `TrustedKnowledgeStore.publish` 发布提交后投递 EVOLVE（代际复用路径共用）。
    - 涉及文件：`fw/ontology/OntologyEvolutionService.java`、`OntologyStore.java`、`fw/trusted/TrustedKnowledgeStore.java`、`api/service/KnowledgeOntologyTaskHandlers.java`（新）
    - 依赖：#12209
    - 验证：AC-02、AC-05、AC-06（版本部分）、AC-10（系统来源）；必要单测 `OntologyPromotionRuleTest`（把阈值判定抽成纯函数）：
      - 恰好达到阈值时生效，差一次时不生效。
      - 单文档库只看出现次数。
      - 达到容量时阻止生效。
      - 计数为 0 时过期。
      - 编码已被 ACTIVE 项占用时判为 MAPPED。
    - 负责：developer-service | 风险：🟡

11. ✅ #12211 结构性变更提案服务
    - 范围：
      - `OntologyProposalService.propose`：校验、影响范围统计、基线版本。
      - `OntologyProposalService.approve`：锁本体行、过期判定、按变更类型修改项表与同义词、生成新版本、登记回填。
      - `OntologyProposalService.reject`：要求填写意见，无副作用。
      - 执行语义见 design"执行语义"表。
    - 涉及文件：`fw/ontology/OntologyProposalService.java`、`OntologyChangeApplier.java`（新，纯函数，作用于快照模型）、`OntologyStore.java`
    - 依赖：#12205、#12210（共用版本生成）
    - 验证：AC-10 至 AC-14；必要单测 `OntologyChangeApplierTest`：
      - 合并后源变为目标的同义词，子类型改挂到目标。
      - 删除后重定向到父类型或 OTHER。
      - OTHER 不可删。
      - 调整父类型时成环被拒。
      - 过期判定：基线落后且涉及项已改时失效；基线落后但涉及项未改时仍可通过。
    - 负责：developer-service | 风险：🟡

### M4 回填与投影

12. ✅ #12212 🔶 回填收敛事务与任务
    - 范围：
      - `OntologyBackfillService` 按 design 步骤 a-k 在单事务内收敛：实体重定向、候选转正（PROMOTED 与 MAPPED）、`entity_key` 重算与实体合并、事实重指向、关系重定向、未归类转正与降级、对称排序、`fact_key` 重算与事实合并（断言迁移）、outbox（含 RENAME 涉及的事实）、watermark、checkpoint，以及回填状态与提案 APPLIED。
      - AAF-130 社区失效挂点（步骤 j2）：若 AAF-130 社区表已合入，本任务写内联 SQL；否则由 AAF-130 在本方法中补充。由协调者按合入顺序确认。
      - `KNOWLEDGE_ONTOLOGY_BACKFILL` 处理器：失败置 FAILED，重试。
      - 追平回填（trigger_key 为 `run:{runId}`）：`publish` 发布提交后判断 run 版本落后时登记并投递。
    - 涉及文件：`fw/ontology/OntologyBackfillService.java`、`OntologyStore.java`、`fw/trusted/TrustedKnowledgeStore.java`（实体与事实合并 SQL、追平登记）、`api/service/KnowledgeOntologyTaskHandlers.java`
    - 依赖：#12210、#12211
    - 验证：AC-06（重新归类）、AC-15、AC-16；必要单测 `OntologyRedirectResolverTest`（重定向链解析：多级合并、删除后父类型也被删除、遇到环立即失败）。收敛 SQL 的正确性与幂等由 #12218 验收覆盖
    - 负责：developer-service | 风险：🔴（实例数据批量改写）

13. ✅ #12213 Neo4j 投影适配
    - 范围：
      - `projectFact`：节点 `type` 仍写编码，增加 `typeId`、`typeName`；边 `predicate` 写关系**显示名**（保持 #12220 排序与前端边标签），增加 `relationCode`、`relationTypeId`；MERGE 前清理同 id 不同 factKey 的旧边。
      - `FactProjection` 增加关系与类型的 ID、编码、显示名。
      - `TrustedKnowledgeStore` 的投影查询：`currentFactProjection`、`currentEntityIds` 只取 CLASSIFIED；`currentFactIds` 补 `object_kind = 'ENTITY'` 与 CLASSIFIED（修正现有 rebuild 在有 LITERAL 事实时必判未收敛的问题）。
      - `isNeo4jAvailable` 由不可用转为可用时执行 `CREATE INDEX … IF NOT EXISTS`（`KnowledgeEntity(typeId)`、`FACT(relationTypeId)`）。
      - `searchFactKeys` 与 `GraphService` 不改。
    - 涉及文件：`fw/trusted/KnowledgeGraphProjectionService.java`、`TrustedKnowledgeStore.java`、`KnowledgeGraphProjectionServiceTest.java`
    - 依赖：#12209
    - 验证：AC-15（投影与重建一致）；更新 `KnowledgeGraphProjectionServiceTest`：Cypher 参数包含 typeId、relationTypeId、relationCode，`predicate` 为显示名，并先删除旧边；#12220 的 `searchFactKeys` 断言不变
    - 负责：developer-service | 风险：🟡

14. ✅ #12214 按类型与关系类型查询事实（P1）
    - 范围：
      - `KnowledgeFactQueryService`、`OntologyFilter`：子类型展开与 redirect 旧类型并集，返回当前断言版本集合。
      - aaf-api 新增 `GET /api/knowledge-bases/{id}/facts`，复用知识库读授权。
    - 涉及文件：`fw/trusted/KnowledgeFactQueryService.java`（新）、`OntologyFilter.java`（新）、`api/controller/KnowledgeBaseController.java`、`api/service/KnowledgeBaseService.java`
    - 依赖：#12209、#12205
    - 验证：AC-24；必要单测：过滤集合展开纯函数（`includeSubtypes` 开或关、redirect 旧类型被纳入），放在 `OntologySnapshotTest` 中
    - 负责：developer-service | 风险：🟡（新增接口）

### M5 管理后台

15. ✅ #12215 🔶 本体后台资源与动作端点（12-07 方案 A：六表补 BaseEntity 列，未编译未测试，见 dev-log）
    - 范围：
      - 注册六个 CRUD 资源：`knowledge.ontology-version`、`entity-type`、`relation-type`、`ontology-candidate`、`ontology-proposal`、`ontology-backfill`。除提案外均只读，提案可创建，`reviewComment` 仅在 PENDING 时可改。
      - 动作端点：提案 approve / reject、候选 reject、回填 retry，均要求 `system:knowledge-base:update` 与知识库对象级授权。
      - 先确认 TenantScope 能否通过 `knowledge_base_id` 继承知识库范围（现有知识库资源为 `ORG_SHARED_WORKSPACE_OPTIONAL`，本体表无 `org_id`），不支持时回到协调者。
    - 涉及文件：`api/KnowledgeOntologyCrudConfiguration.java`（新）、`api/controller/KnowledgeOntology*Controller.java`（新，约 3-6 个）、`api/vo/` 下 VO 与 DTO
    - 依赖：#12211、#12212
    - 验证：AC-13、AC-25（权限）；不写单测，权限与动作由 #12218 验收覆盖
    - 负责：developer-service | 风险：🔴（权限、≥5 文件）

16. ✅ #12216 本体 EntityDef 种子（12-07 随 #12215 完成，未编译未测试）
    - 范围：在 `v108__knowledge_entity_def.sql` 追加六个 EntityDef（slug 与 config 见 design"管理后台"），包括字段、listView、actions 与 confirmMessage；类型与关系类型的 `source` 选项含"系统登记"
    - 涉及文件：`res/seed/view/v108__knowledge_entity_def.sql`
    - 依赖：#12215
    - 验证：AC-25；管理后台能看到六个入口，PENDING 提案显示通过和驳回按钮，FAILED 回填显示重试按钮（人工冒烟，由 tester 在 #12218 中确认）
    - 负责：developer-service | 风险：🟢

17. [ ] #12217 词表超出预算时的确定性裁剪（P2）
    - 范围：`ExtractionContract` 按块裁剪，保留默认 12 类型、按事实数排序的前 N 项、名称或同义词出现在 FOCUS 中的项；块级 schema 摘要计入 `meteredInput`；超出容量时演进不再阻塞（以 #12203 结论为准）。片段登记的容量规则是否同步放宽另行决定
    - 涉及文件：`fw/graph/ExtractionContract.java`、`EntityExtractionService.java`、`fw/ontology/OntologyEvolutionService.java`
    - 依赖：#12206、#12203
    - 验证：必要单测 `ExtractionContractTest` 补充：裁剪结果对同一快照与块是确定的，默认类型始终保留
    - 负责：developer-service | 风险：🟡

### M6 验收与文档

18. ❌ #12218 验收测试（❌ 12-10 人类决定取消测试类任务）
    - 范围：按 AC-01 至 AC-25（协调者采纳 AC-26 至 AC-30 时一并覆盖）编写 `*AcceptanceTest.java` / `*IT.java`（Failsafe），`@DisplayName` 引用 AC 编号。抽取、归一、embedding 使用录制回放或桩。覆盖关键场景：
      - 阈值恰好达到与差一次。
      - 单文档库。
      - 同文档同名不同类型。
      - 合并后重复事实的证据合并。
      - 回填中途失败后重试。
      - 入库代际进行中发生本体变更（追平回填）。
      - 清空 Neo4j 后重建，与回填结果比对（含 LITERAL 事实的库）。
      - #12222：两个并发 `ensure` 登记同一片段只产生一个新版本；登记后的确定性入库不调用消歧模型。
    - 涉及文件：`apps/service/aaf-api/src/test/java/.../acceptance/` 下新增
    - 依赖：M1-M5 与 #12222（#12217 除外）
    - 验证：`test-report.md` 含 AC 覆盖矩阵；`pnpm acceptance:affected` 全绿
    - 负责：tester | 风险：🟡

19. ✅ #12219 同步技术设计文档（12-07 architect；requirement.md 链接留协调者，见 dev-log）
    - 范围：
      - 在 `nexus-knowledge-tech.md` 的"增量实体消歧""Neo4j outbox 投影""v20 schema 与 v21 seed 已实现"等章节补充本体层、系统片段登记与确定性消歧分支。
      - 在 requirement.md"相关设计"中把"待 architect 输出"替换为 design.md 链接（由协调者执行，本次按指示未修改）。
    - 涉及文件：`docs/design/framework/engine/data-knowledge/nexus-knowledge-tech.md`、`docs/task/v0.13/AAF-122/requirement.md`
    - 依赖：#12218
    - 验证：文档链接有效，与实现一致
    - 负责：architect（requirement.md 由协调者） | 风险：🟢

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->

## 依赖图

```text
M0 补跑测试（门禁）
#12203（预研，可并行）──────────────────────────────────────────────┐
#12204 → #12205 → #12206 → #12207 → #12208 → #12209 ─┬→ #12210 ─┬→ #12211 → #12212 → #12215 → #12216
                                                     │          └→ #12222
                                                     ├→ #12213
                                                     └→ #12214
#12206 + #12203 → #12217（P2）
M1-M5 + #12222 → #12218 → #12219
AAF-131 二期 ← #12204～#12213 + #12222；AAF-130 社区分层 ← #12204～#12213（#12212 含社区失效挂点）
```

建议执行顺序：#12210 之后先做 #12222，再做 #12211 → #12212。#12222 与 #12211 互不依赖，可并行；提前完成 #12222 可让 AAF-131 二期尽早开始与 #12212、#12213 并行联调。

## 新增任务

> 开发过程中发现需要新增的任务，由开发者提出，协调者评估后写入

1. ✅ #12222 🔶 系统本体片段登记与确定性抽取来源（developer-service，来源 AAF-131，人类已确认方向 12-05）
   - 范围（细节见 design"系统本体片段登记"与"实体消歧：类型 ID 与确定性分支"）：
     - `OntologyRegistrationPort.ensure(knowledgeBaseId, OntologyFragment)` 与 `OntologyRegistrationService`：先对 `ai_knowledge_ontology` 行 `FOR UPDATE`；片段自检；按编码判定（不存在则登记为 `source = SYSTEM` 的生效项；同编码 ACTIVE 复用，不改名称、定义、父类型与约束；关系约束不一致、同编码 MERGED/DELETED 失败）；容量上限整体校验，不部分登记；有新项时生成一个 `SYSTEM_REGISTERED` 版本，全部复用时不生成；只登记，不投递回填或 EVOLVE，不调用向量模型，不经候选计数与提案。
     - 候选冲突：登记新项时，把同 kind 且 `normalized_name` 或 `code_suggestion` 相同的 OBSERVING 候选置为 MAPPED（填 `mapped_target_id`），只按编码命中时登记同义词，与登记同一事务。
     - 冲突、容量超限与片段非法抛 `NonRetryableTaskException`。
     - `ExtractionOrigin` 的确定性语义：`EntityExtractionService.prepareDeterministic(run, FocusContext, triples)`（复用 `validateAndPrepare`，禁止 `__CANDIDATE__` 与候选引用）；`persist` 对确定性块跳过候选归一；`EntityMention.origin` 来自 `ChunkFacts.origin()`。
     - `IncrementalEntityResolver` 确定性分支：只做同类型同名称精确匹配，多命中取 `created_at` 最早者并告警（`findExactEntities` 排序改为 `e.created_at, e.id`），未命中新建；不走向量召回与 LLM；新建的确定性实体照常写实体向量。
     - 与 #12207 的约定已在 #12207 落实：`beginRun` 直接使用管道计算 fingerprint 时读到的快照与 `versionId`；管道中 `ensure` 的调用点由 AAF-131 接入。
   - 涉及文件：`fw/ontology/OntologyRegistrationPort.java`、`OntologyFragment.java`（含 `EntityTypeDecl`、`RelationTypeDecl`）、`OntologyRegistrationResult.java`、`OntologyRegistrationService.java`（新）、`OntologyStore.java`、`fw/graph/EntityExtractionService.java`、`fw/trusted/IncrementalEntityResolver.java`、`TrustedKnowledgeStore.java`、对应单测
   - 依赖：#12205（版本生成）、#12206（抽取契约与 `ChunkFacts`）、#12209（实例写入与类型 ID 消歧）、#12210（演进的编码冲突保护，用于验证候选 MAPPED 后 EVOLVE 正常）
   - 背景：AAF-131 GLB 结构关系由导入器确定性生成，默认本体不预置关系类型，未归类事实不投影
   - verify: 建议 AC-26 至 AC-30（见 design"对需求的反馈"，待协调者决定是否写入 requirement）；必要单测 `OntologyRegistrationServiceTest` 覆盖新登记、重复登记不产生新版本、非生效同编码失败、约束冲突失败、容量超限失败且无部分登记、父类型不同不算冲突、已有同编码候选登记后变为 MAPPED 且 EVOLVE 不报错；`IncrementalEntityResolverTest` 补充确定性提及不调用向量召回与 LLM、多命中取最早；`EntityExtractionServiceTest` 补充 `prepareDeterministic` 拒绝 `__CANDIDATE__`；并发登记由 tester 在 #12218 IT 覆盖
   - 负责：developer-service | 风险：🔴（新增跨故事端口，改实体消歧）

## 评审状态（🔴 高风险适用）

| 阶段 | 执行次数 | 最后执行 | 状态 | 必须 |
|------|---------|---------|------|------|
| product（需求细化） | 1 | 11-07 | ✅ CLEAR | 🔴 是 |
| architect（技术设计） | 2 | 12-06 | 🔄 IN_PROGRESS（v0.2.0 刷新完成，待人类审核） | 🔴 是 |
| designer（UI 审查） | 0 | — | — 不适用（后台全部由 EntityDef 通用渲染） | 涉及前端时 |
| developer（编码） | 0 | — | ⏳ PENDING | 🔴 是 |
| architect（代码审查） | 0 | — | ⏳ PENDING | 🔴 是 |
| tester（验收测试） | 0 | — | ⏳ PENDING | 🔴 是 |
| qa（过程审计） | 0 | — | ⏳ PENDING | 🔴 是 |

<!-- 状态：⏳ PENDING | 🔄 IN_PROGRESS | ✅ CLEAR | ❌ BLOCKED | ↩️ RETURNED -->
