---
level: Practice
layer: Model
purpose: AAF-133 3D 模型资产管理的技术任务拆分
status: draft
version: 0.3.0
date: 2026-12-07
author: AI/architect
tags:
  - AAF-133
  - 技术任务
related:
  - requirement.md
  - design.md
  - review.md
changelog:
  - 2026-12-07 v0.3.0 | 按 design v0.3.0 并入模型父子关系：#13302 增父子列与约束、#13304 增层级校验与删除约束、#13306 增组成变化重入库与组成加载、#13309～#13312 增父模型字段、筛选与子模型预览、#13314～#13316 增对应验证；新增 #13318 glTF 组成重载与 CONTAINS_MODEL
  - 2026-12-07 v0.2.0 | 按 review.md 修订：#13301 只登记 v600 号段、EntityDef 定为 v111；#13302～#13308、#13310、#13311、#13313、#13314、#13316 按 design v0.2.0（撤回 + 新建同步、修订号来源键、D13、事务外解析、文件校验、通用上传字段）更新内容与 verify
  - 2026-12-07 v0.1.0 | 初版
---

# 技术任务：3D 模型资产管理（AAF-133）

> 需求：[requirement.md](requirement.md) v1.1.0
> 设计：[design.md](design.md) v0.3.0
> 评审：[review.md](review.md)
> 负责人：architect 拆分 | 创建：12-07 | 修订：12-07

## 任务约束

- 🔴 高风险：D1～D14 已获人类批准；父子关系的 D16～D20 经人类审核前，各任务中标"【父子】"的条目不开发，其余条目不受阻；🔶 标记的任务单独请人类或协调者确认后再动手
- 需求文本以 requirement.md v1.1.0 为准；design「需协调者处理 · 父子关系」中的措辞微调由 product 改写后，tester 按新文本验收
- 禁兼容层：知识库直传 GLB、`asset_profile`、知识库原文件接口、旧配置键直接移除，不保留双路径
- 号段：v600-v699 由协调者登记后才可落迁移文件（#13301）
- 接口签名变更以 design「同步修改清单」为准，由协调者同步使用方
- 依赖方向：`module.knowledge` 不得 import `module.asset`
- 不改通用任务队列与任务 ID 规则（D14 选项 A）
- 测试分层：developer 写 `*Test.java`、`*.test.ts(x)`；真实 PostgreSQL/Neo4j 由 tester 写 `*AcceptanceTest.java` / `*IT.java`，前端验收 `*.accept.test.tsx`
- 完工前 `pnpm check:affected` 全绿

## 执行顺序与依赖

1. #13301（协调者）先行；#13309（designer）可与后端并行。
2. 后端主线：#13302 → #13303 → #13304；#13305、#13318 可与 #13302～#13304 并行；#13306 依赖 #13304、#13305、#13318；#13307 依赖 #13305、#13306；#13308 依赖 #13305（派生入口就绪后再删直传）。
3. 前端：#13310 依赖 #13309；#13311（种子）依赖 #13304、#13310；#13312 依赖 #13307、#13309、#13310；#13313 依赖 #13307、#13308、#13312。
4. #13314 依赖 #13306、#13318；#13315 依赖全部开发任务；#13316 依赖 #13315 与 product 完成文本微调；#13317 依赖 #13316。

## 任务列表

### 准备

1. ✅ #13301 号段登记、关联任务改写与需求改写派发（协调者）
   - 在架构约束号段表登记 v600-v699 `module.asset`；EntityDef 种子用 `view/v111__asset_entity_def.sql`
   - 按 design「AAF-131 未完成任务的改写口径」修改 AAF-131 tasks.md（#13108 保留、#13110/#13111 取消并指向本故事、#13112 并入 #13317）；#13108 中 `gltf-importer/v1` 断言随 #13318 改为 v2
   - 【父子】提交 D16～D20 人类审核；把 design「需协调者处理 · 父子关系」中的需求措辞（开放问题 11、12 结论、挂载节点口径）转 product
   - 通知开发库需重建（v20 变更）
   verify: 号段表无重叠；AAF-131 tasks 状态与链接正确；requirement.md 开放问题 11、12 与 design D16～D20 一致

2. ✅ #13309 交互设计（designer）
   - 产出 `ui-design.md`：资产上传表单（先传文件、即时校验反馈、知识库多选默认项）、解析失败与两种 409 提示、详情预览视图与同步状态展示位置（含"内容过期"与跳过知识库提示）、知识库页派生文档只读态与"到资产管理上传"引导
   - 【父子】表单父模型选择与挂载节点输入及其被拒提示；列表"父模型"列、按父模型筛选与"完整模型"快速筛选；详情预览旁子模型列表（名称、挂载节点、解析状态、挂载节点失效标记、点击切换与返回、解析失败子模型的可点性）；删除有子模型父模型被拒提示；`parentSyncs` 中父模型过期提示；"父模型入库中""父模型已被修改"两种 409 文案
   verify: 覆盖 AC-02、AC-03、AC-06、AC-16、AC-17、AC-22、AC-24～AC-28、AC-31 与 D13 过期状态的界面；不出现手写管理页

### 后端

3. ✅ #13302 🔶 资产 schema 与领域模型（developer-service，依赖 #13301）
   - `v600__asset_schema.sql`（含 `derived_revision`、`parse_status` 仅 PARSED/FAILED）
   - 【父子】同一文件增 `parent_id`、`mount_node`、`model_name`、`node_names`，`workspace_id NOT NULL`，`uk_asset_model_id_workspace_v600`、复合外键 `fk_asset_model_parent_v600`、`ck_asset_model_parent_self_v600`、`ck_asset_model_mount_node_v600`、`ck_asset_model_node_names_v600`、`idx_asset_model_parent_v600`（以 design DDL 为准）
   - `v601__asset_seed.sql`：菜单、`asset:model:*`，授予 member、org_admin、admin、super_admin（写法对齐 `v21__knowledge_seed.sql`），user/guest 不授予；字典 `asset_parse_status`（两项）、`asset_model_format`
   - `AssetModel`（`@Version`、`nextRevision()`、`markParsed(profile, modelName, nodeNames)`）、`AssetModelFormat`（迁入 glTF MIME 映射）、`AssetParseStatus`、`AssetModelRepository`、`AssetModelCrudConfiguration`（`WORKSPACE_REQUIRED`）
   - 【父子】`AssetModel.assignParent(parentId, mountNode)`；仓储 `countByParentIdAndDeletedFalse`、`findByParentIdAndParseStatusAndDeletedFalse`、`isAncestorOrSelf`（递归 CTE）、`lockHierarchy`（advisory 事务锁，先查仓库已有封装）；CRUD 筛选 schema 登记 `parentId`（`eq`、`isNull`）；资产错误码（父模型不存在、循环、挂载节点无效、存在子模型）
   - 核实 BaseEntity 在插入前已填 `workspace_id`，不满足时停下转 architect
   verify: 单测覆盖实体业务方法、修订号递增与 `AssetModelFormat` 映射、`assignParent` 在无父模型时拒绝挂载节点；租户范围配置使跨工作区查询为空（AC-07）；迁移脚本中约束与索引名带 `_v600` 后缀

4. ✅ #13303 🔶 模型文件上传端点与文件校验（developer-service，安全变更，依赖 #13302）
   - `AssetModelFileService` 与 `POST /api/asset/models/files`：从 `KnowledgeDocumentUploadService` 迁出先判大小、`DocumentMagicBytes` 头校验、MIME 规范化、`ContentTypeOverrideFile`、模型 `UploadLimits`
   - `resolveModelFile(fileId)`：`requireCurrentOwner` → 大小与 MIME → 重读存储对象文件头 → content_hash
   - 删除 `aaf.knowledge.model-max-size-bytes` 与 yml 间接引用，统一读 `DocumentImportLimits.maxModelBytes`（`aaf.knowledge.document-import.max-model-bytes`）
   - 核实 `DELETE /system/files` 对存在 retain 引用的文件的行为；会物理删除时停下转协调者
   verify: 单测覆盖合法 GLB、伪造扩展名、超限先于读字节、主动内容拦截仍生效、失败时不留存储对象（AC-02）；`resolveModelFile` 拒绝他人 fileId、拒绝 MIME 合法但文件头伪造的文件；系统文件上传接口仍拒收 GLB；核实结论写 dev-log

5. ✅ #13304 资产 CRUD 与解析（developer-service，依赖 #13303）
   - `AssetModelService`：创建与更新按"阶段一事务外校验与解析 → 阶段二短事务写入"实现；更新带乐观锁版本，冲突 409；替换文件按 `content_hash` 判断，解析失败拒绝替换（D11）；删除软删、提交后 release
   - `AssetModelParser`（写入 `model_name`、`node_names`）；`reparse` 动作（PARSED→PARSED 修订加一、PARSED→FAILED 保留原 profile、`model_name`、`node_names` 与绑定）；`GET /api/asset/models/{id}/file`
   - 【父子】`AssetModelHierarchyService`：父模型存在且同工作区、自引用、循环（层级锁内重查）、挂载节点仅在父模型或挂载节点变化时校验（D16、D17）；创建带父、改父、删除在阶段二开头取层级锁；有未删除子模型时删除返回 409 带数量（AC-31）；`AssetModelVO` 的 `parentName`、`mountNodeValid` 按页批量计算；`AssetModelUpdateDTO` 的 `parentId`、`mountNode` 按提交值整体生效，核实 EntityDef 表单清空关系字段时提交 null 并记 dev-log
   verify: 单测覆盖 RobotExpressive 概要 14/3/14 且名称默认 RobotExpressive（AC-01）、外部引用 glTF 为 FAILED 且有原因（AC-03）、只读字段不可改（AC-04）、替换后 stable_id 不变（AC-05）、相同哈希不解析（AC-12）、替换解析失败保留原文件；解析调用发生在事务外（断言解析时无活动事务）；版本不等返回 409；【父子】设置父模型与挂载节点成功（AC-24 后端部分）、自引用与循环被拒且父模型不变（AC-25）、跨工作区父模型被拒（AC-26）、挂载节点不在父模型中或无父模型时被拒、父模型解析失败时不能填挂载节点（AC-27）、父模型换文件后 `mountNodeValid=false` 且不阻塞替换、子模型改描述时不重新校验未变化的挂载节点、有子模型删除被拒（AC-31）、层级变更与删除前调用了层级锁、列表 `parentName` 不逐行查询

6. ✅ #13305 🔶 知识库派生文档接口与管道拆分（developer-service，接口签名变更）
   - `km/api`：`KnowledgeDerivedDocumentApi`（`requireWritable`、`filterWritable`、`ensure`、`rename`、`revoke`、`list`、`requireReadable`、`listReadable`、`DerivedObjectRef`）、`KnowledgeDerivedSourceProvider`（`load(sourceKey)`）
   - `KnowledgeDerivedDocumentService`：`ensure` 按 `importFromDocuments` 顺序（同键跳过 → 撤回同对象前缀旧文档 → `createDerived`）；入口先经注册表校验前缀且只处理 BUSINESS_OBJECT；`rename`/`revoke` 写审计
   - `KnowledgeDerivedSourceRegistry`：前缀唯一、以 ":" 结尾、不与 `doc:` 互为前缀
   - `KnowledgeDocumentRepository.findBySourceTypeAndSourceKeyStartingWithAndDeletedFalse` + v20 部分索引 `idx_ai_knowledge_document_source_key_v20`（`text_pattern_ops`）
   - `KnowledgeDocumentUploadService.createDerived` 复用事务回调，`register` 以当前操作者为 `ownerId`；撤回复用 `revokeAndDeleteDocument`
   - `KnowledgePipelineService.processImported` + `ImportSource`；`KnowledgeDocumentQueueService` 派生分流（任务 ID 规则不变）
   - 默认模式下派生文档删除、重试、启停分块拒绝；`KnowledgeDocumentVO.managedBy`
   - 核实知识库直传文档删除时是否清理 `knowledge_source` 来源档案：有则派生撤回复用；无则写 dev-log 并请协调者登记改进意见（m6）
   verify: 单测覆盖 ensure 新建、同修订已存在只改标题（含 PENDING）、新修订撤回旧文档并新建、旧文档处理中抛冲突；**inbox 中旧任务已 COMPLETED 时新修订产生新任务 ID 并实际执行管道**（B1）；`doc:` 前缀与未登记前缀被拒；非所有者绑定 0302 时 `register` 成功；revoke 不校验写权限且清理；requireReadable 无读权限拒绝与前缀不符拒绝；前缀重复启动失败；派生文档写操作被拒（AC-16）；已撤回文档的排队任务正常结束；`process` 原有用例全部通过

7. ✅ #13318 🔶 glTF 组成重载与 CONTAINS_MODEL（developer-service，framework 接口签名变更，【父子】）
   - `GltfImporter.importDocument(input, filename, List<ModelComponent>)` 与 `ModelComponent`；原两参入口委托空组成
   - 常规章节后写"组成：{模型名}"一节：子模型数量行、每个不同名子模型一句"{P} 包含子模型 {C}。"并生成 `CONTAINS_MODEL` 三元组、挂载说明行仅文本且挂载节点不属于本模型时省略；与父同名不生成三元组；超单节上限拆续节
   - `ONTOLOGY` 增 `CONTAINS_MODEL`（MODEL→MODEL，名"包含"，反向"属于"）；`IMPORTER_VERSION` 升 `gltf-importer/v2`
   - `ModelStructure` 增 `nodeNames`（部件与骨骼唯一节点名）；更新 design「同步修改清单」所列构造点与断言
   verify: 单测覆盖无组成时输出与原入口一致（除版本号）、组成节文本与三元组主客体类型均为 MODEL、同名子模型合并为一条、与父同名不生成三元组、失效挂载节点省略挂载行、证据句全文唯一、`nodeNames` 与实体名节点部分一致（含 `#下标`）、片段自检通过且 `CONTAINS_MODEL` 在已登记 v1 片段的本体上追加登记不冲突

8. ✅ #13306 资产同步编排与派生来源（developer-service，依赖 #13304、#13305、#13318）
   - `AssetKnowledgeSyncService`：创建绑定、差集增删、内容变化修订加一后对可写绑定 `ensure`（D13，不可写跳过并返回 `skippedKnowledgeBaseIds`）、改名 `rename`、删除 `revoke`、`resync` 动作、过期判定（绑定修订 < 资产修订）、409 转换
   - `AssetModelDerivedSource` + `AssetDerivedContent`：按 stable_id 忽略租户加载、非 PARSED 不可重试失败、"模型说明"节、事实 `assetId`
   - 【父子】`syncParents(parentIds)`：按 design「组成变化与重入库」事件表计算受影响直接父模型，同一短事务内修订加一并按 D13 `ensure`，结果写 `AssetSyncResultVO.parentSyncs`；父模型处理中或并发修改时整体 409（两种文案）；`AssetModelDerivedSource.load` 查询解析成功的直接子模型转 `ModelComponent` 调组成重载
   verify: 单测覆盖无写权限绑定被拒且不建文档（AC-10）、FAILED 资产不同步（AC-03）、多知识库各一份（AC-09）、解绑只撤回该库（AC-13）、删除撤回全部（AC-14）、描述不变不调用 ensure（AC-12）、COMPLETED 派生文档改描述与 `resync` 后均新建修订文档（AC-11、AC-15）、部分知识库不可写时只重建可写库且其余标记过期（AC-11a）、派生内容含描述节与 assetId、其他组织的公共知识库中派生文档可加载；【父子】新建 PARSED 子模型使父模型修订加一、新建 FAILED 子模型不影响父模型、改挂时新旧父模型各加一次且子模型自身不重入库（AC-30）、删除子模型使父模型重入库（AC-32）、子模型改名不影响父模型、子模型 `model_name` 变化影响父模型、父模型不可写知识库进入 `parentSyncs`、`load` 仅包含 PARSED 且未删除的直接子模型

9. ✅ #13307 知识库侧资产读取接口（developer-service，依赖 #13305、#13306）
   - `AssetKnowledgeController`：派生文档预览文件、概要批量；`requireReadable` 通过后忽略租户按 stable_id 读资产，只返回预览所需字段；`nosniff`、只返回 glTF MIME
   verify: 单测覆盖有知识库读权限无资产权限可读（AC-18）、无读权限拒绝（AC-19）、非派生文档与跨库文档拒绝、其他组织用户读公共 3D 场景知识库中的派生文档可预览（m8）

10. ✅ #13308 🔶 移除知识库直存（developer-service，删列删接口，依赖 #13305）
    - 知识库直传对 glb/gltf 抛"3D 模型请在资产管理中上传"；删模型上传分支
    - 删原文件接口、`openModelContent`、`DocumentContent`
    - v20 删 `asset_profile`；`publish(run)`；删 `KnowledgeDocument.assetProfile`、VO 字段、`KnowledgeFileCategory.modelContentType(s)`
    verify: 单测覆盖直传 GLB 被拒并提示（AC-20）；原接口路由不存在；`TrustedKnowledgePublishTest`、`TrustedKnowledgeStoreRunTest` 按新签名通过；全仓无 `asset_profile`/`assetProfile` 引用（AC-21）

11. ✅ #13311 EntityDef 种子与动作（developer-service，依赖 #13304、#13310）
    - `view/v111__asset_entity_def.sql`：字段（含 `knowledgeBindings` 过期标记）、`actions`（reparse、resync）、`customViews`（`asset-model-preview`）、`listView`
    - 【父子】字段 `parent`（自引用 relationship、`writeKey=parentId`、`excludeSelf`）、`mountNode`、只读 `parentName`、`mountNodeValid`；列表"父模型"列、`filterableFields` 含 `parentId`、快速筛选"完整模型"（`parentId isNull`）
    verify: 种子可加载、动作端点与权限一致；默认预选 3D 场景知识库；`parseStatus` 字典只含 PARSED/FAILED；【父子】父模型字段与筛选配置字段名与后端 VO、筛选 schema 一致

12. ❌ #13314 资产派生入库单测（developer-service，依赖 #13306、#13318）（❌ 12-10 人类决定取消测试类任务）
    - 补 `RobotExpressive.glb` 测试样本（aaf-framework 与 aaf-api 测试资源）
    - 管道层：派生导入结果经 `processImported` 写入确定性事实、事实证据带 assetId
    - 核实 Neo4j 投影是否携带证据 `attributes`，结论写 dev-log（D7；不携带不阻塞本故事）
    - 【父子】管道层：带组成的父模型导入结果中 `CONTAINS_MODEL` 三元组被接受；核实同一知识库中两份派生文档的同名 MODEL 实体按名称与类型解析为同一实体，不成立时停下转 architect
    verify: 单测在 mock 存储下断言 `Wave DRIVES Hand.R` 三元组被接受且证据带 assetId；同一派生文档被重复投递时第二次不调用 `persist`；【父子】`{P} CONTAINS_MODEL RobotExpressive` 被接受、证据带父模型 assetId；实体解析核实结论写 dev-log

### 前端

13. ✅ #13310 🔶 EntityDef 通用上传字段与关系字段补齐（developer-webui，通用组件，依赖 #13309）
    - `useFileUpload` 增可选 `endpoint`：指定时强制 multipart 走后端端点、跳过 OSS 预签名分支；结果类型 `url`/`key` 视核实改为可选
    - `UploadInput` 改为直接使用 `useFileUpload`，经 `onChange` 写入 `writeKey`（fileId），不再包 `FieldUpload`；`UploadField` 增 `uploadEndpoint`、`writeKey`（可选）
    - 替换与清除不调用 `DELETE /system/files`
    - 核实关系字段"仅可写选项"与"按 stable_id 默认值、不在选项中不预选"；缺失时以通用参数补齐（后端选项接口如需改动，协调者同步 developer-service）
    - 【父子】核实并补齐关系字段：自引用单选、可选 `excludeSelf`（编辑时去掉当前记录）、清空后提交 null；列表筛选栏对关系字段渲染选项、快速筛选支持 `isNull`；均为可选参数，未声明时行为不变
    verify: 单测覆盖上传成功写值、失败显示原因、OSS 模式下指定 endpoint 仍走后端、替换文件不发起远端删除、未声明新属性的字段与 `useFileUpload` 现有调用方行为不变；【父子】`excludeSelf` 时选项不含当前记录、清空提交 null、关系筛选与 `isNull` 快速筛选生成正确的筛选条件、未声明 `excludeSelf` 的关系字段行为不变

14. ✅ #13312 资产预览视图与共享预览组件（developer-webui，依赖 #13307、#13309、#13310）
    - `AssetPreviewDialog` 迁到 `features/asset` 并泛化（模型地址 + 概要 + 标题）；`asset-model-preview` 自定义视图注册
    - `lib/api/rest/asset` hooks（TanStack Query）、`lib/types/asset.ts`；资产保存、`reparse`、`resync` 成功后失效资产详情、知识库文档列表与概要查询
    - 【父子】预览旁子模型列表：CRUD 列表 `parentId eq` 查询、显示名称、挂载节点（含失效标记）与解析状态，点击切换为子模型文件与概要、可返回父模型，无子模型不显示；子模型改挂或删除后失效父模型与原父模型的子模型列表查询；保存结果 `parentSyncs` 的过期提示
    verify: 单测覆盖预览从资产接口加载、驱动关系取自概要、自定义视图已注册（AC-06）、保存后相关查询失效；AAF-130 scene3d 测试通过；【父子】列出子模型并点击切换与返回、无子模型不显示列表、失效挂载节点有标记（AC-28）、预览不加载子模型以外的拼装

15. ✅ #13313 知识库页面改造（developer-webui，依赖 #13307、#13308、#13312）
    - `DocumentUpload` 去 glb/gltf 并给引导；删 `assetProfile`、`documentContent`；增 `managedBy`
    - "3D 资产"卡片计数读资产概要接口；派生文档隐藏删除/重试/启停分块并提示"由资产管理维护"；预览改资产接口，只用列表当前返回的文档 id
    - 确认派生文档 `source_uri` 为空时检索引用的来源链接展示不报错
    verify: 单测覆盖卡片计数来自资产概要（AC-17）、派生文档只读态（AC-16）、上传组件拒收 GLB（AC-20）、来源链接为空不报错；更新三处测试夹具

### 联调、验收与文档

16. ✅ #13315 联调（developer-service + developer-webui，承接 AAF-131 #13110）（✅ 12-10 单模型冒烟：上传、导入配置、入库、检索、3D 页对话；父子模型样本 P 未测）
    - 后台上传 RobotExpressive.glb 绑定 3D 场景知识库 → 入库、检索"Hand.L 使用什么材质"、图谱 Wave 驱动 Hand.R、卡片与预览、改描述后以新修订重新入库、`resync` 已完成文档、解绑与删除撤回；3D 场景页冒烟（AAF-131 dev-log #13103 清单）
    - 【父子】上传父模型样本 P 与 RobotExpressive，设 RobotExpressive 父模型为 P 并填挂载节点，两者同步到同一知识库：列表"父模型"列与筛选、P 预览子模型列表切换、P 派生文档"组成"一节、图谱 P 包含 RobotExpressive 并可到达 RobotExpressive/Hand.L、改挂与删除子模型后 P 重新入库、删除有子模型的 P 被拒
    verify: `pnpm check:affected` 全绿；冒烟记录写入 dev-log

17. ❌ #13316 验收测试（tester，承接 AAF-131 #13111，依赖 product 完成文本微调）（❌ 12-10 人类决定取消测试类任务）
    - `*AcceptanceTest.java` 覆盖 AC-01～AC-05、AC-07～AC-15、AC-11a、AC-19～AC-21（AC-08、AC-14 回指在 `ai_knowledge_fact_evidence.attributes` 验证）；`*.accept.test.tsx` 覆盖 AC-06、AC-16～AC-18、AC-22；AC-23 人工冒烟
    - 【父子】准备父模型样本 P（内嵌资源 glTF，含 `RobotMount` 网格节点，见 design「测试与守护」）；`*AcceptanceTest.java` 覆盖 AC-24～AC-27、AC-29～AC-32，含两请求并发互设父模型只有一个成功、复合外键拒绝跨工作区写入；`*.accept.test.tsx` 覆盖 AC-24 前端部分与 AC-28
    - 产出 `test-report.md`（AC 覆盖矩阵）
    verify: `pnpm acceptance:affected` 全绿；AC 覆盖矩阵含 AC-01～AC-32 与 AC-11a

18. ✅ #13317 文档同步（协调者，承接 AAF-131 #13112）（✅ 12-09 — architect）
    - PRD 多模态矩阵：GLB/glTF 经资产派生进入知识库，知识库不支持直传
    - `nexus-knowledge-tech.md`：派生来源接口、修订号来源键与撤回新建、`processImported`、确定性抽取、`CONTAINS_MODEL` 与"组成"章节
    - AAF-131 design 标注被本故事替换的章节
    verify: 文档链接有效

<!-- 状态标记：[ ] 待开始 | ⏳ 进行中 | ✅ 已完成 | ❌ 已取消 | 🚫 阻塞中 -->

## 新增任务

> 开发过程中发现需要新增的任务，由开发者提出，协调者评估后写入

## 评审状态（🔴 高风险适用）

| 阶段 | 执行次数 | 最后执行 | 状态 | 必须 |
|------|---------|---------|------|------|
| product（需求细化） | 2 | 12-07 | ✅ v1.1.0；待按 design「需协调者处理 · 父子关系」微调措辞 | 🔴 是 |
| architect（技术设计） | 3 | 12-07 | 🔄 v0.3.0：D1～D14 已批准，D15 方向已确认，D16～D20 待人类审核 | 🔴 是 |
| designer（UI 设计） | 0 | — | ⏳ PENDING | 涉及前端 |
| developer（编码） | 0 | — | ⏳ PENDING | 🔴 是 |
| architect（代码审查） | 0 | — | ⏳ PENDING | 🔴 是 |
| tester（验收测试） | 0 | — | ⏳ PENDING | 🔴 是 |
| qa（过程审计） | 0 | — | ⏳ PENDING | 🔴 是 |
