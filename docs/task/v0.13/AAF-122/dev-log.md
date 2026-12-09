# 开发记录：AAF-122 知识图谱领域本体与实例双层抽取

执行者：AI/developer-service（协调者复核）

## #12201 精确别名匹配加类型一致条件

✅ 2026-11-07 — developer-service

- 精确匹配与候选召回均按规范化类型过滤
- 空类型以写入值 Concept 参与匹配
- 同文档同名异类型解析为两实体
- 大模型消歧候选限同类型，杜绝误 LINK

## #12202 LITERAL 只允许短值

✅ 2026-11-07 — developer-service

- LITERAL 限 32 字符，禁句子分隔符
- 违规者逐条丢弃，同块其他事实不受影响
- 提示词补规则与整句反例
- 契约升 knowledge-fact-schema-v6，计入 fingerprint

> 未编译、未运行测试与 check（按人类 11-07 指示）。合入前需补跑 `pnpm nx test service`。

## #12220 图谱检索降噪

✅ 2026-11-07 — 协调者

- 直接命中删 predicate 条件，只按实体名
- 实体名不足 2 字不参与命中
- 截断前按双端命中、predicate、名长排序
- 邻居扩展按置信度降序截断

## #12221 predicate 规范化提示词

✅ 2026-11-07 — 协调者

- predicate 限 2-6 字规范动词或属性名
- 情态词移入 attributes.modality
- 禁描述性短语，附正反例
- 契约升 knowledge-fact-schema-v7，计入 fingerprint

> 未编译、未运行测试与 check（按人类 11-07 指示）。本体设计 design.md 中的 `knowledge-fact-schema-v7` 需顺延为 v8。

## 实现文件

| 文件 | 说明 |
|------|------|
| `aaf-framework/.../trusted/TrustedKnowledgeStore.java` | `findExactEntities`、`findEntityCandidates` 新增 `normalizedType` 参数与类型条件 |
| `aaf-framework/.../trusted/IncrementalEntityResolver.java` | 传入 `MentionKey.normalizedType()`；`entityType()` 统一空类型回退 |
| `aaf-framework/.../graph/EntityExtractionPrompt.java` | `MAX_LITERAL_LENGTH`、`LITERAL_SENTENCE_DELIMITERS`、指令与契约版本 v6 |
| `aaf-framework/.../graph/EntityExtractionService.java` | `validateLiteralValue` |
| `IncrementalEntityResolverTest.java`、`EntityExtractionServiceTest.java` | 更新签名并覆盖 AC-17 至 AC-20 |
| `aaf-framework/.../trusted/KnowledgeGraphProjectionService.java` | `searchFactKeys` 直接命中与邻居扩展的 Cypher（#12220） |
| `KnowledgeGraphProjectionServiceTest.java` | 同步 Cypher 断言（#12220） |
| `aaf-framework/.../graph/EntityExtractionPrompt.java` | predicate 规则与契约版本 v7（#12221） |

## 实现决策

- 同名不同类型不再合并，抽取器对同一事物给出不同类型时会产生两个实体；本体回填（后续任务）负责归类后合并。
- SQL 侧类型规范化用 `lower(btrim(regexp_replace(...)))`，与 Java `normalize()` 对齐，无需改表。

## 注意事项

- 抽取契约升级后，已入库文档的 fingerprint 变化，重新入库会走新 run。

## #12203 预研：百炼 strict JSON Schema 大枚举

✅ 12-06 — 协调者

- qwen3.8-flash 原生接口 strict schema，枚举 100～1600 均接受
- 延迟 4～8 秒，与枚举规模无明显关系
- 1600 枚举输入约 2 万 token，成本随枚举线性增长
- 容量默认 64/96 维持，瓶颈在 token 不在平台
- 样本 3 篇：类型全部复用，0 候选，存在硬套关系

> **观察**：模型强烈倾向复用已有关系，语义不符时也硬套（如"有助于降低"归为 PROVIDES、"预防"归为 CAUSES 且方向反了）；ENTITY 宾语出现空 objectType。建议 #12206 提示词明确"语义不符用 `__CANDIDATE__`，不得套用相近关系"，服务端复核丢弃 ENTITY 空类型。探针脚本未入库（系统临时目录）。

## #12204 v20 本体表、实例表改列、默认本体触发器；v12 归一提示词种子

✅ 12-06 — developer-service

- v20 增本体 11 表，实例 4 表改列与约束
- 触发器写 12 默认类型与 v1 快照，无关系与向量
- 决策：symmetric 为 PG 保留字，列名改 is_symmetric
- 补枚举 CHECK、编码正则与版本复合外键
- v12 抽取模板加 {ontology}，新增归一模板两条

> **问题**：TrustedKnowledgeStore 仍写 `entity_type`、`predicate`，`beginRun` 未写 run 新增的 NOT NULL 列 → 本任务后真实入库在写 run/实体/事实时失败，直到 #12207（run 列）、#12209（实体与事实列）、#12213（投影查询）完成。同步需要类型 ID，无法按最小改动先做，未改。单测 mock JDBC，不受影响。`{ontology}` 在 #12206 前会原样发给模型。

> **沉淀**：快照摘要的规范形式为"键字典序、无空白、数组按 code 排序、null 照常输出"的 JSON 的 UTF-8 sha256；触发器用 `to_json` 拼接同一文本，`ORDER BY code COLLATE "C"` 与 Java `String` 排序一致。本地 PG 回滚事务实测：v20 全量执行通过，3 个知识库各得 12 类型（OTHER 受保护）、版本 1 ACTIVE、0 关系、0 向量。

## #12205 本体快照、存储与层级校验

✅ 12-06 — developer-service

- 新增 ontology 包 6 类，配置写入 application.yaml
- 快照规范化不依赖全局 JsonMapper，解析即校验摘要
- Store 写操作要求事务（MANDATORY），先锁本体行
- 层级：成环、超 3 层、OTHER 作父或删除移动均拒
- 单测 16 条，含 SQL 触发器样本逐字比对

> **注意**（留给后续任务）：
> - 归一模板约定输出字段 `key`、`action`（SAME / SUSPECT / NEW）、`targetKey`，#12208 的 `OntologyMappingDecision` 与 schema 需一致。
> - DB 对 `code` 有 `^[A-Z][A-Z0-9_]{1,47}$` CHECK，哈希编码 `T_/R_{8位}` 须用大写十六进制（#12206、#12210）。
> - `OntologyStore.buildSnapshot` 已含重定向链解析（多级、成环即失败，关系链终止于 DELETED 不登记）；#12212 的 `OntologyRedirectResolver` 应复用或抽取此逻辑，避免两套。
> - OTHER 除不能作父类型、不能删除外，本实现也禁止调整其父类型（设计未写，按"OTHER 保护"从严）。
> - 默认 12 类型的中文名与定义由开发拟定（见 v20 触发器），可由 product 调整；调整后需同步 `default-ontology-v1.canonical.json` 样本与摘要常量。
> - `OntologyProperties` 只注册未注入；`KnowledgeIngestConfigurationService`、`CorePromptCacheWarmup` 加载归一模板属 #12207。

## #12206 抽取契约按本体构建，契约升 v9

✅ 12-06 — developer-service

- ExtractionContract 按快照生成 strict enum、指令与词表块
- 删 ExtractedEntityType 与静态 schema，契约升 v9
- ChunkFacts(context, origin, facts, candidates) 独立；增 ExtractionOrigin
- 候选证据、上限 20、引用清理；空类型 ENTITY 丢弃；哈希码大写
- 指令与 v12 种子：语义不符必用 __CANDIDATE__，禁硬套

> **注意**（与 tasks 的偏差及留给后续任务）：
> - RunContext 本任务先加 `extractionContract`（extract 需从 run 取契约），store/重建处暂传 null，extract 遇 null 抛 IllegalStateException；#12207 在 beginRun/findRun 填入并追加 `ontology` 等字段。
> - KnowledgeAiMeter 结构化结果由 `List<ExtractedTriple>` 改为 `ExtractedFacts`（候选需随计量单元回放），tasks 未列此文件。
> - fingerprint 暂以 `sha256(BASE_INSTRUCTIONS)` 替代已删的 OUTPUT_INSTRUCTIONS，#12207 换为 `contract.instructionsDigest()` 并追加快照与 schema 摘要。
> - 词表块为 JSON 数组，每项加 `kind`（ENTITY_TYPE / RELATION_TYPE），关系项含 `subject`、`object`、`entity`、`literal`。
> - #12208 归一应复用 `ExtractionContract.normalizeCandidateName`；#12210 哈希编码复用 `ExtractionContract.fallbackCode`。候选 `code` 与已有生效项同码的冲突未处理（属 #12210）。

## #12207 run 冻结本体版本，fingerprint 与配置加载

✅ 12-06 — developer-service

- 管道只读一次快照，同一份算 fingerprint 并传 beginRun
- fingerprint 换 instructionsDigest，增快照/schema/归一摘要
- run 写入版本 ID、快照摘要与归一提示词；RunContext 加 ontology
- 复用 run 按 ontology_version_id 加载快照，版本不符即拒
- 未编译、未运行测试（用户要求），仅同步签名相关单测

> **注意**（留给后续任务）：
> - 新增占位 `OntologyNormalizationPrompt`（仅 `OUTPUT_CONTRACT_VERSION`），#12208 在此补 schema 与指令，改输出结构须升版本。
> - 归一模型复用 `entityResolutionModelId`，run 未单列归一模型；归一距离分档以 `auto|judge` 文本摘要计入 fingerprint，知识库级 `settings` 覆盖未计入（#12208 起用覆盖时需补）。
> - `ensure` 调用点仍为注释占位，由 AAF-131 接入；EVOLVE 与追平回填投递随 #12210 / #12212。
> - 向量重建构造的 `RunContext` 本体字段为 null，不可用于抽取或归一。
## #12208 候选归一

✅ 12-06 — developer-service

- 新增 OntologyCandidateNormalizer：精确/同义词→向量分档→模型判断
- 契约 v1 定 key/action/targetKey schema 与指令；Meter 增归一计量
- 缺向量的生效项与 OBSERVING 候选同批向量化补齐
- 决策：结果按 kind|规范化名称键控；MapToItem 加 inverse
- 未编译、未运行测试（用户要求），未新增单测

> **注意**（留给后续任务）：
> - #12209 用 `NormalizationResult.resolve(candidate)` 取结果（块内候选 key 不跨块唯一）；`MapToItem.inverse` 为 true 时交换主客体；`Observe/Rejected` 的支持行与实例写入在 #12209。
> - 反向名称只参与精确匹配与模型判断（nearest 展开 inverse 项）；向量直接映射一律按正向，向量只按"名称+定义"计算。
> - 距离分档只用平台 `OntologyProperties`，知识库 `settings` 不覆盖，fingerprint 不变；若后续启用覆盖需同步计入 fingerprint。
> - 写入用 TransactionTemplate 短事务，未取本体行锁（同义词/候选依赖唯一键 ON CONFLICT）；EXPIRED 命中即复活为 OBSERVING，OBSERVING 命中生效项即置 MAPPED。
> - 新增计量阶段 `knowledge-ontology-normalization`（积分流水标签"本体归一"）；`OntologyCandidateNormalizerTest` 按用户要求未写，合入前需补跑 `pnpm nx test service`。

## #12209 实例写入改造：类型 ID、关系归一、约束校验、版本记录

✅ 12-06 — developer-service

- persist：LLM 块候选归一→类型/关系改写→约束→消歧→对称排序→写入
- 实体按 entity_type_id 消歧与写入；键与管道 NORMALIZATION_VERSION 升 v2
- 事实写 relation_type_id/classification/predicate_text；断言写版本与 raw_predicate
- 新增 FactRelationNormalizer：反向交换、子类型约束、LITERAL 许可、对称排序
- 未编译、未运行测试（用户要求）；仅同步签名相关单测，未写新单测

> **注意**（与 tasks 的偏差及留给后续任务）：
> - 约束校验移到消歧之前：只依赖类型，先校验可避免为被拒事实新建实体；结果与设计顺序等价。
> - 支持行只写 Observe 候选（类型或关系），与断言同事务；Rejected 不计数、不写 `type_candidate_id`/`relation_candidate_id`，实例按回退类型或未归类写入。
> - 对称排序按 UUID 字符串字典序（与 PG uuid 排序一致，Java `UUID.compareTo` 为有符号比较不可用）；#12212 回填 SQL 用 uuid 比较即可对齐。反向写法用于 LITERAL 客体时拒绝。
> - `IncrementalEntityResolver` 遇非 LLM 提及直接抛错，#12222 在此接确定性精确分支；`findExactEntities` 排序未改（属 #12222）。删除"空类型回退 Concept"单测（类型 ID 必填后不再适用）。
> - 未做：`FactRelationNormalizerTest`（tasks 列为必要单测，按用户要求未写）；约束拒绝只记 warn，未做原因计数；`currentFactProjection` 仍读旧列 `predicate`/`entity_type`，图谱投影在 #12213 前会失败。

## #12213 Neo4j 投影适配

✅ 12-06 — developer-service

- 投影改读 relation_type/entity_type 表；predicate 取关系显示名
- 节点增 typeId/typeName，边增 relationCode/relationTypeId
- 三个投影查询只取 CLASSIFIED；currentFactIds 补 object_kind
- MERGE 前删同 id 异 factKey 旧边；恢复连接时建两条索引
- 未编译、未运行测试（用户要求），未改单测

> **注意**：
> - `FactProjection` 未另加 `relationName`，`predicate` 即显示名，避免同值双字段；类型显示名放 `ProjectedEntity.typeName`。
> - tasks 列的 `KnowledgeGraphProjectionServiceTest` 新断言（typeId、relationCode、旧边删除）按用户要求未写；现有用例不受签名变更影响，合入前需补跑 `pnpm nx test service`。
> - 索引建立失败与连接失败同样处理（暂停投影 1 分钟后重探）。
> - 全仓扫描：入库→投影→检索链路已无读 `ai_knowledge_fact.predicate` / `ai_knowledge_entity.entity_type` 的 SQL；`GraphService`、`searchFactKeys` 读的是 Neo4j 边属性 `predicate`（显示名），按设计不改。

## #12210 本体演进任务：计数、自动生效、过期、系统合并提案

✅ 12-06 — developer-service

- 新增 OntologyEvolutionService：锁本体行，SQL 聚合计数，生效/过期/阻止
- 阈值与编码冲突保护抽为纯函数 OntologyPromotionRule
- 有新项生成一个版本，疑似目标生成 SYSTEM 合并提案，登记回填
- publish 两条路径提交后投递 EVOLVE；aaf-api 增 EVOLVE 处理器
- 未编译、未运行测试（用户要求）；仅同步构造签名相关单测

> **注意**（与设计的偏差及留给后续任务）：
> - 任务 ID 改为 `knowledge-ontology-evolve:{kbId}:{runId}`：任务 inbox 对已完成的 ID 不再执行，按知识库固定 ID 只会演进一次；同一代际复用发布共用一个 ID。投递失败只告警，不影响已提交的发布。
> - 回填只登记（`version:{no}`）不投递，BACKFILL 处理器与投递随 #12212（避免投递无处理器任务）。只产生 MAPPED、无新版本时不登记回填，候选实例等下一次回填收敛。
> - 编码冲突：建议编码被同 kind ACTIVE 项占用 → MAPPED；被非生效项占用 → 哈希编码（复用 `ExtractionContract.fallbackCode`），哈希编码再被非生效项占用时写 `blocked_reason = CODE_CONFLICT`。同批候选同编码时后者映射到先生效的新项。
> - EXPIRED 条件：已发布支持为 0、无未终结 run 的支持行且首个 run 已终结（防止进行中代际的候选被提前过期）。容量不足时按出现次数、文档数降序先生效。
> - 自动生效关系不加约束：主客体不限，`allows_entity_object` 与 `allows_literal_object` 均为 true，不对称、无反向名称。系统提案 impact 由 `OntologyStore.candidateImpactJson` 按候选统计，#12211 可复用。`OntologyPromotionRuleTest`（tasks 列为必要单测）按用户要求未写，合入前需补跑 `pnpm nx test service`。

## #12222 系统本体片段登记与确定性抽取来源

✅ 12-06 — developer-service

- 新增 OntologyRegistrationPort/Service：锁本体行，按编码判定，先全校验后写入
- 新项置同名或同编码 OBSERVING 候选为 MAPPED，有新项生成 SYSTEM_REGISTERED 版本
- prepareDeterministic 复用 validateAndPrepare，任一无效即整批失败
- 消歧确定性分支：精确匹配，多命中取最早并告警；findExactEntities 按创建时间排序
- 未编译、未运行测试（用户要求）；未新增单测，未接管道调用点

> **注意**：
> - prepareDeterministic 不做关系约束校验；约束丢弃发生在 persist，被接受数与产出数比对由 AAF-131 管道完成。三元组按 evidenceQuote 归属分块、超 100 条分批均由调用方负责。
> - 关系约束比对按实体类型 ID 集合；引用片段内新类型或已有约束指向非生效类型时判为不一致。复用项（含父类型不同）不改动，复用的同编码候选交给 #12210 的编码冲突保护。
> - 片段自检另加：不允许实体客体时不能声明客体类型、反向名称 ≤ 32 字、source ≤ 64 字符。
> - tasks 列的 OntologyRegistrationServiceTest、IncrementalEntityResolverTest/EntityExtractionServiceTest 补充用例按用户要求未写；格式化未执行，合入前需跑 pnpm nx run service:fix 与 pnpm nx test service。
## #12211 结构性变更提案服务

✅ 12-06 — developer-service

- 新增 OntologyChangeApplier：纯函数校验五类变更，产出有序项表操作
- 新增 OntologyProposalService：propose 锁内试算、查重、记影响与基线
- approve 先判过期，再改项表与同义词、生成版本、登记回填
- Store 增提案查询/行锁、同义词改指向、涉及项影响统计
- 未编译、未运行测试（用户要求）；未写 OntologyChangeApplierTest

> **注意**（与设计的偏差及留给后续任务）：
> - 过期时提案置 EXPIRED 并返回 ProposalReviewResult(EXPIRED)，不抛异常（抛异常会回滚状态）；#12215 端点据此提示失败。变更校验失败抛 BusinessException(400)，提案保持 PENDING。
> - 实体类型 MERGE / DELETE 时，生效关系约束中的源类型改为重定向目标（目标类型、父类型或 OTHER），否则快照因约束引用非生效类型而失败；DELETE 不改指同义词（归一按快照过滤非生效项）。
> - 回填只登记 ersion:{no} 不投递，与 #12210 一致，投递与 APPLIED 由 #12212 完成。影响范围：管理员提案用新增的 itemImpactJson（涉及项当前实例）；系统合并提案仍用 candidateImpactJson（新项实例尚挂在候选上）。
> - ActorRef、ProposalDraft、ProposalReviewResult 为 OntologyProposalService 内嵌 record；origin 按操作者类型取 ADMIN（HUMAN）或 SYSTEM（AI）。RENAME 载荷键 
ame/definition/inverseName，CHANGE_CONSTRAINT 键 subjectTypeCodes/objectTypeCodes/llowsEntityObject/llowsLiteralObject/symmetric/inverseName，未给出的保持原值。
> - 合入前需跑 pnpm nx run service:fix 与 pnpm nx test service，并补 OntologyChangeApplierTest（tasks 列为必要单测）。

## #12212 回填收敛事务与任务

✅ 12-06 — developer-service

- 新增 OntologyBackfillService：锁本体行，单事务按 a-k 收敛
- 实体/事实改键先挪临时键再落键，冲突即合并
- 新增 BackfillQueue 与 BACKFILL 处理器；演进/审批/发布后投递
- 成功置 SUCCEEDED 并 APPLIED 全部 APPROVED 提案；失败置 FAILED 重抛
- 未编译、未运行测试（用户要求）；未写 OntologyRedirectResolverTest

> **注意**（与设计的偏差及留给后续任务）：
> - 投递拆为 `OntologyBackfillQueue`：回填服务依赖 TrustedKnowledgeStore 的收敛 SQL，而演进、审批、发布都要投递，放在回填服务会成环。追平回填并入 `OntologyEvolutionService.afterPublish`（原 `enqueueAfterCommit` 改为私有），TrustedKnowledgeStore 构造签名不变。
> - 新增 `OntologyRedirectResolver`（按 ID 解析，DELETED 关系为 null），`OntologyStore.buildSnapshot` 的重定向改用它；演进服务内的 activeEntity/activeRelation 未动。
> - 步骤 g 不比对旧约束，按当前约束复核全部"有限制"关系的已归类事实；h 对全部对称关系排序（`COLLATE "C"` 文本比较）；重投影另含类型被改写实体的事实与 `changed_version_no = 目标版本号` 的生效项的事实。MAPPED 关系候选若写法为反向同义词，转正时交换主客体，字面值则保持未归类。
> - 删除关系转未归类时 `predicate_text` 不改（即首条断言 raw_predicate 的规范化写法）。outbox 事件键 `fact:{id}:backfill:{backfillId}:w{水位}`，run_id 为空。
> - j2 社区挂点：AAF-130 社区表未合入，仅在 `OntologyBackfillService.converge` 步骤 c 后留注释，由后合入者补内联 SQL。投递失败只告警，回填保持 PENDING，手动重试端点属 #12215；合入前需跑 `pnpm nx run service:fix` 与 `pnpm nx test service`。

## #12214 按类型与关系类型查询事实

✅ 12-06 — developer-service

- 快照增过滤展开纯函数：子类型与重定向旧编码并集
- 新增 OntologyFilter 与 KnowledgeFactQueryService，按事实 ID 键集分页
- 只取当前断言，带本体版本号与证据 ID
- 新增 GET /api/knowledge-bases/{id}/facts，复用 requireEntity 读授权
- 未编译、未运行测试（用户要求）；未写 OntologySnapshotTest 用例

> **注意**：
> - 实体类型过滤匹配主体或客体，与关系类型过滤取交集；按编码比对实例当前类型（编码永不变），回填前仍挂旧类型的实例经重定向旧编码命中，返回的 typeCode/relationCode 已映射为生效编码。
> - 包含未归类与字面值事实（relationCode/object 为 null）；请求编码全部非生效时直接返回空页，不报错。FactQuery/FactView/EntityRef/FactPage 内嵌于服务，FactPage 另带当前本体版本号。
> - 合入前需跑 `pnpm nx run service:fix` 与 `pnpm nx test service`，并补 OntologySnapshotTest 的 includeSubtypes 开关与 redirect 用例。

## #12215 本体后台资源与动作端点

🚫 12-06 — developer-service（按 tasks 约定回到协调者，未改代码）

- 结论：现有 TenantScope 无法经 knowledge_base_id 继承知识库范围
- CRUD 链路要求 E extends BaseEntity：Long 自增 id、org_id/workspace_id、deleted、version
- tenantSpec 直接读 root.get("orgId")/("workspaceId")；本体六表为 UUID 主键且无这些列
- kind=code 的 EntityDef 启动时经 EntityDefService.validateCodeResource 校验资源在 CRUD 目录中，资源缺失即启动失败
- 未编译、未运行测试（用户要求）；无代码改动

> **问题**：设计"复用 CrudResourceDefinitions + EntityDef 通用渲染"与本体表结构（UUID 主键、无租户列）冲突。可选方案：
> - A 改 schema：六表补 BaseEntity 列与 Long 主键。与全链路 UUID 外键冲突，OntologyStore/回填 SQL 大面积改写，不推荐。
> - B 扩 CRUD 框架：新增"父资源继承"范围（按 knowledgeBaseId 子查询知识库 org/workspace）并支持非 BaseEntity、UUID 主键。改 aaf-framework crud 与授权，🔴 架构变更。
> - C 记录级 customView：本体六视图挂在 `knowledge-base` EntityDef 的 customViews 下，后端提供 `/api/knowledge-bases/{id}/ontology/...` 查询与动作端点，读复用 `requireEntity`、动作要求 update 与对象级授权（同 #12214 模式）。需 designer/developer-webui 做前端组件，且需改 design"不需要 customViews"的结论。
> 建议 C（不改框架与 schema，权限不扩大）；须协调者/人类确认后再开发。

## #12216 本体 EntityDef 种子

🚫 12-06 — developer-service（随 #12215 阻塞，未改 v108）

- kind=code 依赖 #12215 注册的六个资源，资源不存在时种子导致启动审计失败
- 若选方案 C，本任务改为在 knowledge-base 的 customViews 追加本体视图项
- 未编译、未运行测试（用户要求）

## #12215 本体后台资源与动作端点

✅ 12-07 — developer-service（方案 A，人类已选）

- v20 六表补 row_id 主键与 BaseEntity 列，UUID id 改 UNIQUE
- org/workspace 随知识库：触发器、六处 INSERT、变更同步触发器
- 注册六个资源，读取固定 ADMIN_MAINTENANCE，租户同知识库
- 动作：提案通过/驳回、候选驳回、回填重试，均校验知识库 UPDATE
- 未编译、未运行测试、未格式化（用户要求）；未新增单测

> **决策**：UUID 列保持原名 `id`（业务键与全部复合外键目标），新增 `row_id` 作 CRUD 主键，JPA 以 `@AttributeOverride` 映射 `BaseEntity.id → row_id`、UUID 映射为只读 `stableId`；时间与提案创建者复用已有 `created_at / updated_at / created_by(_type)`。相比改名 `stable_id`，OntologyStore、回填、投影与事实查询 SQL 全部不动，只改六处 INSERT。代价：物理列 `id` 不是 JPA 主键，BaseCrudService 批量软删除的原生 SQL（`WHERE id IN`）不适用，因此六个资源都不开放 DELETE / ARCHIVE。
>
> **注意**：
> - 资源键带 `knowledge-` 前缀（如 `knowledge.knowledge-ontology-proposal`）：validateCodeResource 要求 EntityDef slug 等于资源键末段，design 原写的 `knowledge.ontology-proposal` 无法通过，design 已同步。
> - 资源 PersonalScope 为 none，若允许 DEFAULT 读取，同组织成员可看到他人私有知识库的本体，因此 Service 覆写 page/queryWindow/getById 固定走 ADMIN_MAINTENANCE，且不暴露 REFERENCE / OPTIONS / EXPORT。
> - approve 返回 EXPIRED 时提案服务已置失效并提交，Controller 再返回 `Result.error(BAD_REQUEST, 提案已失效…)` 由动作组件提示；reject 以已保存的 reviewComment 为 comment，为空先拒绝。提案创建委托 `OntologyProposalService.propose`，不经 JPA 插入。
> - 候选驳回新增 `OntologyStore.rejectCandidate`（持本体行锁，仅 OBSERVING）；回填重试为 sync（PENDING/FAILED），提交后按原任务 ID 重新投递，与 design 原写的 async、仅 FAILED 不同（异步跟踪需任务事件归属用户，当前投递无此信息）。
> - 合入前需跑 `pnpm nx run service:fix`、`pnpm nx test service` 与 `check:affected`；Hibernate `ddl-auto=validate` 与 CRUD 资源编译在启动期校验，需本地重建库后确认启动通过。

## #12216 本体 EntityDef 种子

✅ 12-07 — developer-service（随 #12215，方案 A）

- v108 追加六个 EntityDef：字段、listView、actions、confirmMessage
- 字段名按 VO 与资源快照，relationship 指向 knowledge.knowledge-base
- 提案审核意见 PENDING 可编辑，驳回前先保存；来源含"系统登记"
- v12"管理"分组追加六个 /module/{slug} 菜单，角色绑定沿用管理员全量
- 未编译、未启动审计（用户要求）；人工冒烟由 tester 在 #12218 确认

## #12219 同步技术设计文档

✅ 12-07 — architect

- nexus-knowledge-tech 升 1.4.0，增"领域本体层"章
- 补指纹本体摘要、契约 v9、类型 ID 消歧、事实键 v2
- Neo4j 类型属性、只投影已归类、v20/v12/v108 落地表
- design 升 0.3.0：回写 #12204～#12216、#12222 偏差
- 只改文档；requirement 相关设计链接留协调者

> **问题**（提请协调者）：
> - #12219 依赖的 #12218 未完成，文档按已提交代码同步，验收后若有偏差需再改。
> - nexus-knowledge-tech 写"知识模块用 v20-v399 号段"，与 architecture-constraints 号段表（v300-v399 为 device）冲突，未改。
> - nexus-knowledge-tech "固定输出契约"中 v2"任一元素不合法则代际失败"已被逐条丢弃规则替代，本次只补 v9 说明，旧段落待协调者决定是否重写。
> - tasks.md"评审状态"表仍为 developer PENDING 等旧状态，未更新。

## #12215 本体六表主键对齐（修订）

✅ 12-07 — developer-service（人类已确认）

- v20 六表：row_id 改 id BIGINT 主键，UUID 改名 stable_id
- 指向六表的外键与 UNIQUE 改为 stable_id，引用列名不变
- 实体去 row_id 覆写，stableId 映射 stable_id
- 本体/事实/社区 SQL 改按 stable_id 关联，GROUP BY 按主键 id
- 未编译、未运行测试、未格式化（用户要求）；未新增单测

> **问题**：按 UNIQUE 的 UUID 分组不构成函数依赖，`r.display_name` 报 GROUP BY 错 → 改用 `id BIGINT` 主键并按主键分组。nexus-knowledge-tech.md 仍写旧 row_id 方案，待协调者同步。

## 实体与事实只读列表（增量）

✅ 12-08 — developer-service（人类已确认）

- v20 实体/事实表加 row_no，建只读后台视图
- 新增 knowledge-entity / knowledge-fact 只读资源与 EntityDef
- 关系筛选：知识库、实体类型、关系类型；分类与关键字
- 实体/关系类型开放 _options，选择器走维护模式
- 未编译、未运行测试、未格式化（用户要求）；未新增单测

> **问题**：通用 CRUD 选择器原只走 DEFAULT，本体资源无个人范围，DEFAULT 会越过私有知识库 → BaseCrudService 增 `optionsWithAccess`，本体基类固定 ADMIN_MAINTENANCE。

## 事实状态筛选与类型选项按知识库过滤（增量）

✅ 12-08 — developer-service（人类已确认）

- 事实视图去 WHERE，改出 is_current 列
- 事实资源开放 isCurrent 布尔等值筛选
- 类型 _options 接受 knowledgeBaseId（Long/UUID）
- 类型选项文案改"中文名（编码）"
- 未编译、未运行测试、未格式化（用户要求）；未新增单测

> **问题**：EntityDef 无默认筛选字段，仅加 quickFilters「当前有效」；select 单元格严格比较值，布尔 isCurrent 需前端按字符串匹配才显示徽标。

## 关系字段 dependsOn 联动（增量）

✅ 12-08 — developer-webui（人类已确认）

- RelationshipField 增 dependsOn{field,param}，与 optionParams 合并
- 表单：适配器读依赖值，依赖单独修改时清空当前选择
- 筛选栏：依赖筛选值变化时移除依赖它的关系筛选
- v108 实体类型、主体类型、关系类型筛选按知识库联动
- 未编译、未运行测试、未格式化（用户要求）；未新增单测

## 快速筛选默认激活与布尔徽标（增量）

✅ 12-08 — developer-webui（人类已确认）

- QuickFilter 增 defaultActive，schema 同步
- Toolbar 挂载时 URL 无筛选则 replace 套用默认
- 每实体每次挂载仅判定一次，取消后不再套用
- BadgeCell 按 String(value) 匹配选项
- v108 事实「当前有效」默认激活；未编译、未测试（用户要求）
