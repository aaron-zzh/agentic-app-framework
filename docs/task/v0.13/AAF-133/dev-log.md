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

## 资产模型骨骼数显示（未编号）

✅ 12-08 — developer-service（按要求未编译、未运行测试、未补单测）

- AssetModelVO 增 boneCount，取 profile.bones；toVO/withWarnings 同步
- CRUD list 字段集增 boneCount；v111 增只读字段“骨骼数”与列表列（动画数后）
- Asset3dCard 计数加“骨骼”，取 profile.bones；类型 AssetModel 增 boneCount
- AssetModelPreview 无统计行，未改；测试无 VO 构造与计数断言，未改

## #S1 解析概要补部件结构与四组显示名（framework）

✅ 12-09 — developer-service（按要求未编译、未运行测试、未补单测）

- ModelAssetProfile 增 partNodes（名、上级部件、材质）与 materialNames
- ModelDisplayNames 扩为 parts/materials/animations/expressions 四组
- 部件、材质句式带中文名：部件 左手（M/Hand.L）使用材质 主体漆面（M/Main）；描述追加中文名
- IMPORTER_VERSION 升 gltf-importer/v3，全部派生文档 fingerprint 变化
- 决策：上级部件取最近带网格祖先，或挂在祖先骨骼上的部件（自身挂载骨骼除外）

> **问题**：设计原文"跳过骨骼"按字面实现时 RobotExpressive 全部部件为顶层（网格节点无网格祖先）→ 改为"祖先骨骼上挂载的部件"。按样本推算 10/14 与旧 manifest 一致；Foot.L/R（挂在 Bone 下）与 Hand.L/R（蒙皮、在根节点下）为顶层，旧 manifest 分别为 LowerLeg、Arm。#S3 清单组装单测需按此预期或由 architect 定规则。

## #S2 scene_config 取代 display_names（asset）

✅ 12-09 — developer-service（按要求未编译、未运行测试、未补单测）

- v600 改 scene_config jsonb + 约束 ck_asset_model_scene_config_v600；v111 字段换 sceneConfig
- AssetSceneConfig 取代 AssetDisplayNames：结构解析、键校验、对齐、覆盖、knowledgeNames()
- AssetSceneConfigDefaults 取代旧词表：部件识别左右、动画名+loop/holdOnFinish、表情名、材质不猜
- 修订：changeSceneConfig 只比四组中文名（D31）；更新提交值等于库中值视为未提交
- DTO 收 JsonNode sceneConfig，VO 返回；错误码改 ASSET_MODEL_SCENE_CONFIG_INVALID；测试资源 aaf-api src/test/resources/gltf/RobotExpressive.scene-config.json

> **注意**：前端只做类型同步：AssetModel/AssetKnowledgeProfile.sceneConfig、ModelAssetProfile 增可选 partNodes/materialNames，AssetModelPreview 等改读 sceneConfig.*.name。留 #S6：AssetModelPreview 的 animationLoopsOf 改读 sceneConfig.loop/holdOnFinish、EntityDef json"从文件导入"。manifest.json 未删（#S3）。AssetModelTest 仅同步 profile 构造参数。
## #S3 资产场景清单、scene3d 新接口与 scene_control 改造

✅ 12-09 — developer-service（按要求未编译、未运行测试、未补单测）

- 协调者决定：PartConfig 增 parent 覆盖推算上级；校验在模型内、非自身、无环；reconcile 清失效 parent
- asset.api 增 AssetSceneApi、SceneManifest；AssetSceneReadService 按当前工作区+PARSED 读，不用 runIgnoring
- AssetSceneManifestAssembler 组装：上级=parentOf（配置优先），总成部件由 assembly 反查
- scene3d：SceneAssetController 三接口（列表/清单/文件），失败一律 404；删 Registry、旧路由、manifest.json
- SceneControlTool 改 assetId、增 DESCRIBE（只读摘要无 clientCommand）；技能 md 升 v2，去写死取值

> **注意**：技能 md 仅在技能表为空时加载（SkillMarkdownSourceSynchronizer），已有库需重建或手工更新，未写种子迁移。SceneManifestControllerTest 删除；SceneControlToolTest 改用测试资源配置经组装器构造清单（测试 import 了 asset 的 domain/service）。webui 的 scene-manifest-consistency.test.ts 读已删 manifest.json，现会失败，按设计由 #S5 删除；public/models/scene3d/robot/README.md 与 bootstrap/scene3d/robot-assets.md 仍提及 manifest.json（后者为知识库资料，未改）。

## #S4 页面会话上下文核实

✅ 12-09 — developer-service（只核实，未改代码）

- 结论：现有通路不能把页面上下文送到提示或工具层，按要求停止，未改协议
- CHAT 模式 chatRequest 固定 Input.variables=Map.of()，forwardedProps 只读 mode/assistantId/role/skill/taskModelSelection/projectId
- AG-UI context 声明为"接收但不消费"，state 服务端不消费；InvocationContext 无页面上下文字段
- 可复用通路：Input.variables 已会作为"结构化输入变量"材料进上下文（parseInput），仅 EXECUTION 模式经 forwardedProps.request 可填
- 需框架改动（待协调者评估）：CHAT 模式接收白名单页面上下文（如 forwardedProps.pageContext 或 AG-UI context）映射到 Input.variables，并同步 RunRequest 契约注释与前端 ForwardedPropsHttpAgent 使用方

> **注意**：在此之前 #S5 只能按 D29 备选 B 交付；B 需要 scene_control 支持缺省 assetId 的 DESCRIBE 列出可用资产，本次未实现（属 #S4 停止范围），需协调者确认后补。

## #S4 页面会话上下文打通（方案 A）

✅ 12-09 — developer-service（按要求未编译、未运行测试、未 lint）

- forwardedProps.pageContext 可选，白名单仅 assetId（UUID 串）；他键 WARN 忽略，格式非法 400
- CHAT 经 AssetSceneApi.findManifest 校验（当前工作区+PARSED）；不可读 WARN 忽略，不阻断
- 可读映射 Input.variables：currentAssetId、currentAssetName，进"结构化输入变量"材料
- 决策：scene_control 不回退当前资产，assetId 仍必填；InvocationContext 不加字段，免改 framework 签名
- 前端：ChatterPageSession.pageContext → GlobalChatter → ChatterRuntime → forwardedProps.pageContext；技能 md 升 v3

> **注意**：仅 CHAT 消费，EXECUTION/TEAM 带 pageContext 时 WARN 忽略。技能 md 仅技能表为空时加载，已有库需手工更新。#S5 在 3D 页调用 useChatterPageSession({ ..., pageContext: { assetId } })；未改既有测试（构造器无测试引用，forwardedProps 断言不受影响）。

## #S5 3D 场景前端改读资产

✅ 12-09 — developer-webui（按要求未编译、未 typecheck、未运行测试、未 lint，未补单测）

- scene3d.ts：useSceneAssets/useSceneManifest/useSceneAssetFile，类型改 assetId，删 node、bones；404 不重试、不弹全局错
- 页面：nuqs 读写 `?asset=`，缺省取首项；右上 SceneAssetPicker；无资产 SceneAssetEmpty，有 create 权限才给"去资产管理上传"
- SceneCanvas 经文件接口取 blob + useModelBlobUrl；部件绑定 {key,node:key}；store/command sceneId→assetId，切换资产重挂载
- SceneControlCard 按 args.action 识别 DESCRIBE：显示"读取场景信息/已读取"，不派发、不报"指令未执行"
- 删 scene-manifest-consistency.test.ts 与 public RobotExpressive.glb；README 改为上传与导入说明；三处测试同步字段

> **注意**：pageContext 依赖 #S4（ChatterPageSession.pageContext 已在代码中，传 { assetId }）。PartPanel 未配置业务属性显示"未配置"或不显示。仓库内已无 RobotExpressive.glb 副本（测试资源仅 scene-config.json，GLB 样本待 #13314），演示需从 three.js 示例下载后上传。

## #S6 sceneConfig 文件导入与预览播放行为

✅ 12-09 — developer-webui（按要求未编译、未 typecheck、未运行测试、未 lint，未补单测）

- JsonField 增可选 importFile {accept}，类型与 entity-def-schema 同步；JsonInput 显示"从文件导入"
- 导入在浏览器端读取，≤1 MB、须为合法 JSON，格式化后填入编辑器，随表单保存走后端校验
- v111 sceneConfig 加 importFile，说明补 parent（上级部件原名、不能指向自身或成环）与示例
- AssetModelPreview 删 animationLoopsOf 名称推断，loop/holdOnFinish 读 sceneConfig.animations，缺项按不循环
- 非循环动画播完：holdOnFinish 停末帧，其余回到"停止"

> **注意**：v111 为种子，已有库需重建或手工更新 sys_entity_def 后才显示导入按钮。
## #S7 欢迎建议改为角色级配置

✅ 12-09 — developer-service（按要求未编译、未运行测试、未 lint）

- v2 ai_role 加 welcome_suggestions JSONB；Role/RoleVO/RoleCreateDTO 同步，≤6 项、prompt 非空 ≤100 字
- 种子：generalist 写通用三条，scene-3d 写四条；v106 角色表单加 json 字段
- 接口 GET /system/chat/suggestions?skill=：skill 经 roleByExplicitSkill 定位角色，否则默认助理默认角色
- 删 WelcomeSuggestionService 硬编码表；前端删 pageSession.suggestions 与 SCENE_SUGGESTIONS，按 skill 查询
- kiro 组无对应角色（种子无代码开发类 Role），未迁移，直接删除

> **注意**：v2/v12/v106 均为改既有脚本，已有库需重建或手工补列与种子。技能无法唯一定位角色时接口与执行路由一致报错，前端静默回退兜底建议。

## #13317 文档同步

✅ 12-09 — architect

- PRD 多模态矩阵增 GLB/glTF 行：经资产派生，禁直传
- nexus-knowledge-tech 增派生文档与结构化导入一节
- 本体层落地补实体/事实只读视图（row_no）
- design、scene3d 设计增"实现偏差"；D21 标为被 D22 取代
- AAF-131 design 标注被替换章节；只改文档，未编译

## #13315 联调

✅ 12-10 — 协调者

- 单模型冒烟通过；父子样本 P 未测
- 导入器 v4：蒙皮部件按有效关节推上级，Hand 归 Arm
- json 字段增 valueType，种子 36 个字段按 DTO 声明
- 新增 tags 字段类型，资产与数字人标签改用
- 知识库管理改 EntityDef 列表，删手写运维页

> RobotExpressive 的 Foot.L/R 在文件中挂根骨骼（IK 脚骨），解析仍为顶层，由演示配置 parent 覆盖为 LowerLeg。