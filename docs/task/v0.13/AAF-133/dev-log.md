# 开发记录：3D 模型资产管理（AAF-133）

## 实现文件

| 文件 | 说明 |
|------|------|

## 实现决策

## 注意事项

## #13302 资产 schema 与领域模型

✅ 12-07 — developer-service（未编译、未运行测试）

- v600 建 asset_model 含父子列与约束；v601 种子权限、菜单、字典
- 核实：BaseEntity 不填 workspace_id，由 BaseCrudService.applyTenant 于 save 前写入；NOT NULL 可行，#13304 创建须经 createEntityWithAccess
- 权限读码用 asset:model:read（CRUD 段为 read，非设计中 query）；file_id 不加外键
- @Version 仿 AigcProjectSchedule 覆盖基类 version 列，需 IT 验 409
- CRUD 资源与 parentId eq/isNull 筛选已注册；创建与更新暂拒，待 #13304；错误码段 12_000_000

> **注意**：`AssetModelFormat` 已承载模型 MIME 映射，`KnowledgeFileCategory` 中的同名映射仍被知识库直传使用，由 #13308 删除。

## #13303 模型文件上传端点与文件校验

✅ 12-07 — developer-service（未编译、未运行测试，单测未补）

- 新增 AssetModelFileService 与 POST /api/asset/models/files（create 或 update 权限）
- resolveModelFile：requireCurrentOwner→大小→MIME→重读头；哈希缺失时流式算 SHA-256
- 删 aaf.knowledge.model-max-size-bytes，yml 直配 document-import.max-model-bytes；直传 @Value 暂改读此键
- 核实：DELETE /system/files 有引用即 400 拒绝，无引用仅标 PENDING_DELETE，不物理删除；无需转协调者
- 核实：文件模块无"从未被引用文件"清理，上传未建资产的文件长留 ACTIVE，记为已知限制

> **注意**：知识库直传仍保留 uploadModel 与 ContentTypeOverrideFile 副本（临时重复），#13308 删除；系统上传与 OSS 直传确认用默认白名单，仍拒收模型 MIME。

## #13305 知识库派生文档接口与管道拆分

✅ 12-07 — developer-service（未编译、未运行测试）

- km/api 增 KnowledgeDerivedDocumentApi、KnowledgeDerivedSourceProvider；注册表启动校验前缀，入口仅认 BUSINESS_OBJECT+已登记前缀
- ensure：同键只改标题大小→撤回同对象前缀旧文档→createDerived；跨组织文档读写在 runIgnoring 内，审计用 AuditLogService
- 管道拆 processImported+ImportSource，process 委托；队列按前缀分流，任务 ID 不变；publish 与 asset_profile 留 #13308
- 核实：register 接受 sourceFileId=null（DocumentService.register 无非空校验，列可空）；ownerId 取当前操作者
- 核实 m6：直传删除不清理 knowledge_source 档案（清理任务只删存储文件），派生同缺口，请协调者登记改进意见

> **注意**：revokeAndDeleteDocument 改包内可见且原样抛 TaskExecutionInProgressException，deleteDocument 与文档库导入在调用处转 409；派生文档删除、默认模式重试、启停分块拒绝，提示"由{managedBy}维护"。B1 单测 KnowledgeDocumentQueueServiceTest 一个。

## #13308 移除知识库直存

✅ 12-07 — developer-service（未编译、未运行测试）

- 直传遇 glb/gltf 抛 400"3D 模型请在资产管理中上传"；删 uploadModel、ContentTypeOverrideFile 等
- 删原文件接口、openModelContent、DocumentContent 及无用 FileStoragePort 依赖
- v20 删 asset_profile 列与注释；实体、VO 删 assetProfile；publish(run)，两条 UPDATE 不再写该列
- KnowledgeFileCategory 仅留 modelFileTypes；MODEL_3D 筛选不变，命中派生文档（file_type glb/gltf）
- 测试：删原文件与模型直传用例，上传测试改为拒收用例；publish 两测试改新签名

> **注意**：前端仍引用 assetProfile 与 documentContent（Asset3dCard、AssetPreviewDialog、knowledge.ts、三处夹具），#13313 处理前 webui 类型与后端不一致；开发库需按 v20 重建。

## #13304 资产 CRUD 与解析

✅ 12-07 — developer-service（未编译、未运行测试，单测未补）

- create/update/reparse 改 NOT_SUPPORTED：事务外解析，TransactionTemplate 短事务写；更新与重解析走具名 UPDATE（命令登记于 AssetModelCrudConfiguration），锁后比对版本 409
- 替换按 content_hash 判；解析失败 400 拒替换（D11）；描述或文件变则修订加一；reparse 三态按设计，PARSED→PARSED 加一
- 父模型保存后于 afterCreate 设（锁+重查+flush 令版本一致）；改父/删除取 advisory 锁；mountNodeValid、parentName 按页批量算
- 协调者决定：VO 增 syncStatus（AssetSyncStatus.summarize 为计算入口）与 warnings，v601 登记 asset_sync_status；本任务均留 null，#13306 填充；更新返回 AssetModelVO，删除保持 `Result<Void>`
- 核实：表单跳过 undefined、清空关系字段提交 null；DTO 中缺省与 null 不可分，parentId 省略即清空父模型，父模型字段只读或隐藏会误清

> **注意**：release 改在事务内（仅删引用行并标延期删除，不删存储对象，随事务回滚），与设计"提交后 release"不同；knowledgeBaseIds 本任务忽略，绑定与 requireWritable 由 #13306 接入；创建阶段一未做权限预检，越权在阶段二拒绝但已付解析成本。

## #13306 资产同步编排与派生来源

✅ 12-07 — developer-service（未编译、未运行测试，单测未补）

- AssetKnowledgeSyncService：绑定差集 ensure/revoke、改名 rename、内容变化仅可写库重入库，跳过者入 warnings（D13）；resync 动作与 COMMAND_RESYNC
- AssetModelDerivedSource：按 stable_id 忽略租户加载，非 PARSED 不可重试；直接子模型转 ModelComponent 调组成重载；AssetDerivedContent 追加"模型说明"节、三元组 attributes.assetId
- 组成变化只重入库直接父模型（改挂新旧两个），父模型修订加一并 saveAndFlush；处理中/并发修改分别 409；parentSyncs 以 warnings 文案返回（未建 AssetSyncResultVO，沿 #13304 决定）
- km/api 增 listByObjects（一次 LIKE OR 查询），列表 syncStatus 按页批量汇总；详情另填 knowledgeBaseIds、knowledgeBindings（stale=修订落后）
- #13304 遗留：创建阶段一先 enforce(CREATE) 与 requireWritable，再解析；更新阶段一对新增绑定 requireWritable

> **注意**：删除接口仍返回 `Result<Void>`，子模型删除触发的父模型过期提示不随响应返回；KnowledgeDerivedDocumentApi 新增方法属接口变更，需协调者知悉。

## #13307 知识库侧资产读取接口

✅ 12-07 — developer-service（未编译、未运行测试，单测未补）

- AssetKnowledgeController + AssetKnowledgeReadService：先 requireReadable/listReadable，后 runIgnoring 按 stable_id 读资产
- 文件：`GET /api/asset/models/knowledge/{kbId}/documents/{docId}/file`，glTF MIME、inline、nosniff，流式
- 概要：`GET /api/asset/models/knowledge/{kbId}/profiles?documentIds=1,2` → `Result<List<AssetKnowledgeProfileVO>>`
- VO 字段 documentId、assetStableId、name、format（GLB/GLTF）、profile（可 null）；按入参序，非派生/跨库/资产已删略去，单次 ≤200
- 文件响应头抽 AssetModelFileResponses 与管理后台共用；stable_id 解析抽 parseStableId 共用

> **注意**：前端 #13312/#13313：profile 为 null 或文档不在结果中即不显示计数；无读权限由 requireReadableKnowledgeBase（CRUD 读取）拒绝，可能为 403 或 404，两者都需处理。

## #13310 EntityDef 通用上传字段与关系字段补齐

✅ 12-07 — developer-webui（未编译、未 typecheck、未运行测试，单测未补）

- useFileUpload 增 endpoint：走 buildApiUrl(endpoint) multipart、跳过 OSS；url 保持必填，专用端点无直链时为空串，增可选 format/contentHash
- UploadInput 独立成文件，用 useFileUpload；writeKey 模式值为 {fileId,name,size,format}，FormView 提交 fileId，未选不提交；替换/移除不调远端删除；上传中经表单运行时上下文登记，FormView 拒绝提交
- 关系字段：excludeSelf（取表单记录 id）、非必填单选可"清除选择"并提交 null、optionParams 附加到选项请求、新建时按 defaultValue 预选且仅当出现在选项中（取前 100 条）
- 列表：FilterBar、SearchBar 对 relationship 渲染选项，条件字段取 writeKey；isNull 快速筛选核实已支持，无需改
- 核实：visibleWhen 为假时原样提交 → 新增可选 clearWhenHidden 以 null 提交；通用删除确认无按实体文案 → 未实现 deleteConfirmMessage，按 ui-design 先用 description，待协调者评估

> **注意**：通用 `_options` 不支持只列可写，optionParams（如 operation=UPDATE）需 developer-service 在知识库选项接口实现，否则选项含不可写库；#13304 已知"parentId 省略即清空"，#13311 详情 VO 须返回 `parent`（{id,label}）与 `knowledgeBases`，否则保存会误清。relationship 与 writeKey 上传 schema 改为接受 null。

## #13311 EntityDef 种子与动作

✅ 12-07 — developer-service（未编译、未运行测试、未验证种子加载）

- 新建 view/v111：slug asset-model；上传、父模型（excludeSelf）、挂载节点（clearWhenHidden）、知识库（optionParams UPDATE、默认 0302）；字段平铺，未用 formView.layout
- 动作端点改 POST /actions/reparse、/actions/resync，请求体 {id}（AssetModelActionDTO）：EntityActions 只 POST 固定 endpoint，不替换 {id}；与设计路径不同
- AssetModelUpdateDTO.version 改名 expectedVersion，对齐实体引擎 withExpectedVersion，否则表单保存 400
- 详情 VO 增 file（AssetModelFileVO）、parent、knowledgeBases（ResourceRefDTO），供表单回显；file 回传同一 fileId 视为未换文件
- 知识库 _options 增 operation=UPDATE：在标准选项内逐项 requireWritableKnowledgeBase 过滤，签名不变，参数从请求读取
- 补 AC-22：ResourceRefDTO 加可选 stableId（NON_NULL）；BaseCrudService 抽 toOption 钩子，知识库覆写填 stable_id，其他资源输出不变（12-07，未编译未测）

> **注意**：选项 id 为数字主键，defaultValue 写 stable_id 时 RelationshipDefaultSeeder 按 id 匹配不会命中，0302 实际不预选（AC-22），需协调者定：选项返回 stableId 或前端按 stableId 匹配。file 按 displayModes 拆两条同名字段（创建必填、编辑可空）。

## #13312 资产预览视图与共享预览组件

✅ 12-07 — developer-webui（未编译、未 typecheck、未运行测试，单测未补）

- 预览主体拆为 features/asset AssetModelPreview（文件查询注入 + 概要），知识库弹窗已改用；asset-model-preview 视图三栏：子模型/同步卡片、画布、控制面板
- 子模型走查询窗口 parentId eq，前端按名排序取 50；切换只存组件状态；解析失败只给详情链接；无子模型不渲染
- useAssetModelDetail 与表单共用详情键，绑定待处理/处理中 5 秒轮询；同步卡片显示状态、失败原因、内容过期
- 实体引擎增 registerMutationEffect：保存、新建、同步动作后执行；资产注册为失效文件/知识库查询并以警告提示 warnings 与解析失败
- AC-22：选项带 stableId 时按 stableId 匹配 defaultValue，RelationOption 增 stableId?

> **注意**：知识库侧 AssetPreviewDialog 仍在 features/knowledge 且读原文件接口与 assetProfile，迁入 features/asset 与数据源切换（useAssetKnowledgeModelFile/Profiles 已备）留 #13313；子模型列表按名排序在前端做（未确认 name 可服务端排序）；entity-create-view.test 补 useQueryClient 局部 mock。
## #13313 知识库页面改造

✅ 12-07 — developer-webui（未编译、未 typecheck、未运行测试，单测未补）

- AssetPreviewDialog 迁 features/asset，读 useAssetKnowledgeModelFile；403/404 就地提示不重试，其余可重试
- query-client 增 meta.handlesForbidden：该查询 403 不跳 /studio；知识库侧文件查询已声明
- 卡片计数取 useAssetKnowledgeProfiles（≤200，加载骨架）；派生文档加"由{managedBy}维护"，删删除/重试/启停分块
- 3D 区只放 managedBy 非空的 glb/gltf；预览只存文档 id，列表刷新后旧 id 自动关闭
- 上传去 glb/gltf：本地失败"3D 模型请在资产管理中上传"+资产管理入口（asset-model read 权限才为链接）

> **注意**：删 assetProfile、documentContent/useKnowledgeDocumentContent 及引用；测试夹具与迁移后弹窗测试只做同步。检索来源 sourceUri 已为可空且界面有回退，未改。权限用 useEntityAccess("asset-model").read 代替菜单码 asset:model:query。

## 动画与表情中文显示名（后端，D21，未编号）

✅ 12-08 — developer-service（按要求未编译、未运行测试、未补单测）

- v600 增 display_names jsonb；值对象 AssetDisplayNames，词表常量类 AssetDisplayNameDefaults
- markParsed 对齐：保留已有、删不存在、词表补齐；创建覆盖、更新整体替换
- displayNames 校验错误 12_000_016；变化即修订加一，按 D14 重入库
- GltfImporter 组成重载增 ModelDisplayNames；ModelAssetProfile 增 expressionNames
- 派生句"动画 挥手（模型/Wave）"，实体名不变，描述追加中文名；v111 表单增字段

> **注意**：更新同时换文件时，displayNames 按新文件校验，表单回传旧原名会 400，前端换文件后需先去掉新文件中不存在的键；IMPORTER_VERSION 未升（无显示名时输出不变）。AssetModelTest 仅同步 profile 构造参数。

## 动画与表情中文显示名（前端，D21，未编号）

✅ 12-08 — developer-webui（按要求未编译、未 typecheck、未运行测试、未补单测）

- 类型增 AssetDisplayNames；AssetModel.displayNames、ModelAssetProfile.expressionNames
- AssetModelPreview 增 displayNames：动画、表情按钮与"驱动动画"徽标显示中文名，无映射回退原名，title 为原名
- 播放与表情控制仍传原名；预览视图取详情 displayNames（子模型同取其详情）
- 知识库侧 AssetPreviewDialog 传 null：AssetKnowledgeProfileVO 无 displayNames，显示原名
- scene3d 未改；夹具无 ModelAssetProfile/AssetModel 对象，无需同步

> **注意**：知识库侧要显示中文名需后端 AssetKnowledgeProfileVO 增 displayNames，前端再同步类型并透传；表单换文件后清理失效键（见后端注意）未在本次处理。