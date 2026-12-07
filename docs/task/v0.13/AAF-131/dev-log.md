# 开发记录：知识库 3D 资产（GLB）解析入库与资产列表预览（AAF-131）

执行者：AI/coordinator

## 实现文件

| 文件 | 说明 |
|------|------|

## 实现决策

- 首期只做 GLB 与内嵌资源 glTF（12-05）
- PostgreSQL 为真理源，不单独写 Neo4j（12-05）
- 结构关系确定性生成，免 LLM 抽取（12-05）
- 不新增资产表，只加 asset_profile 列（12-05）
- 预览抽取 AAF-130 渲染能力共享（12-05）
- 三审修改后通过，修订 v1.2.1（12-05）
  - 上传移一期，只改知识库上传
  - 无导入器改通用不可重试失败
  - 本体登记先于冻结；冲突即失败
  - 结构事实计数不符即不发布
  - #12222 补候选冲突与加锁

## 注意事项

- 设计待 architect 审查与人类审核，审核前不开发

## #13103 抽取共享 ModelViewer

✅ 12-05 — developer-webui

- 新增 `features/scene3d/viewer/`：绑定、useModelScene、受控 ModelViewer
- 鉴权加载 useModelBlobUrl：卸载清缓存并 revoke
- SceneCanvas 改为 store → props 薄封装
- 决策：未传 view 按包围盒取景，场景页仍用固定视角
- 未传部件定义取全部网格节点，重名追加 `#节点下标`

3D 场景页冒烟步骤（`/studio/create/tools/scene3d`）：

1. 进入页面：机器人待机动画播放，视角同改造前
2. 快捷按钮播放"挥手"：结束后回到待机
3. 切换各表情与"默认"：面部平滑过渡
4. 点击画布部件：部件青色高亮、部件面板显示卡片；点空白取消选中
5. 部件卡片"高亮 / 聚焦 / 隐藏 / 显示"：分别橙色高亮、镜头框选、部件消失与恢复
6. 对话"把手换成灰色材质""挥挥手""重置"：指令卡片显示已执行，画布同步；重置回到初始视角
7. 离开再进入：从干净状态开始，不重放历史指令

## #13104 上传组件、筛选与卡片

✅ 12-05 — developer-webui

- 上传放行 glb/gltf，本地先拦超 50 MB 模型
- 详情页加"全部 / 文档 / 3D 资产"筛选，传 fileCategory
- 3D 资产卡片；"3D + 暂不支持解析"显示"解析待上线"
- 状态展示表移至 `features/knowledge/document-status.ts`
- 文档库导入对话框注明不支持 GLB

## #13105 资产预览对话框

✅ 12-05 — developer-webui

- `features/knowledge/components/AssetPreviewDialog.tsx`，页面 dynamic 引入
- 原文件经 `knowledgeApi.documentContent` 取 blob，gcTime 0
- 动画、表情、部件与材质取自已加载模型
- 交互状态在组件内，不进全局 store

> **注意**：ModelViewer 单测在 jsdom 下替换 Canvas 与 drei，未覆盖真实 WebGL 渲染；以上冒烟清单需联调时人工走一遍（#13110）。

## #13101 知识库上传放行 GLB

✅ 12-06 — developer-service

- `DocumentMagicBytes` 增 glb 头与 gltf `asset.version` 校验
- `uploadCurrent` 增 `UploadLimits` 重载，仍走 `UploadPolicy`
- 模型分支：先判大小，glb 只读 12 字节，MIME 规范化
- 无导入器抛不可重试异常，原因 `UNSUPPORTED_FILE_TYPE_ERROR`
- 决策：`DocumentImportLimits` 加 `@ConstructorBinding`

> **问题**：record 另有无参构造器 → Boot 按 JavaBean 绑定且无 setter → 配置值被静默忽略；加 `@ConstructorBinding` 后 `max-model-bytes` 才生效（`DocumentImportLimitsTest` 覆盖）。

## #13102 原文件接口与列表筛选

✅ 12-06 — developer-service

- 新增 `GET /{id}/documents/{documentId}/content`，仅 glb/gltf
- 读权限 + 文档归属校验，响应加 `nosniff`
- 列表增 `fileCategory`：`MODEL_3D` / `DOCUMENT` / 缺省全部
- 新增 `KnowledgeFileCategory`，统一模型类型与 MIME 映射
- `DOCUMENT` 含 file_type 为空的文档

## #13106 导入器契约与 GltfImporter

✅ 12-06 — developer-service（未编译、未运行测试）

- `ImportResult` 增 `structure`，全部构造点传 null
- 新增 `GltfImporter`/`GltfModel`/`ModelStructure`/`ModelAssetProfile`
- 偏差：旋转阈值 3°（Wave 中 UpperArm.R 仅 4.9°）
- 偏差：重名下标按同类型判定；阈值与上限为常量
- 删前端"解析待上线"分支；`TextNormalizer` 改 public

> **注意**：单节上限 480 字，知识库分块小于此值时证据句可能跨块，#13107 完整性校验会判失败；挂载骨骼不含顶层节点，父节点带网格时记为挂载于部件；骨骼也产出 DRIVES（ANIMATION→BONE）；RobotExpressive 单测与 `src/test/resources/gltf/` 样本按用户要求未添加，待 #13110 前补齐。

## #13107 确定性抽取接入管道

✅ 12-06 — developer-service（未编译、未运行测试）

- 结构化文档先 `ensure` 再读一次快照，fingerprint 追加导入器版本
- 跳过 LLM；按证据句定位首个分块，每块按 100 条分批 `prepareDeterministic`
- `persist` 写入数≠产出数或证据未落块即不可重试失败；persist 抛错不降级
- 决策：模型文档块大小强制不小于 480（`ModelStructure.MAX_SECTION_CHARACTERS`），证据不跨块
- 偏差：焦点上下文不带邻块；#13107 单测按用户要求未添加

## #13109 资产概要（后端）

✅ 12-06 — developer-service（未编译、未运行测试）

- v20 `ai_knowledge_document` 增 `asset_profile JSONB`（直接改 v20）
- 决策：`publish(run, ModelAssetProfile)` 参数传入，首发与代际复用两条 UPDATE 同写；非结构化传 null 置空；序列化失败随事务回滚
- 实体 `assetProfile` 只读映射（JSON），`KnowledgeDocumentVO` 在 `chunkCount` 后增 `assetProfile`，两处构造点同步
- 同步测试：`TrustedKnowledgePublishTest`、`TrustedKnowledgeStoreRunTest` 改为 `publish(run, null)`；概要写入/复用/回滚单测按用户要求未添加
- 前端待办（developer-webui）：`KnowledgeDocument` 类型加 `assetProfile: { format; parts; materials; animations; expressions; bones; triangles; bboxMin/bboxMax: [x,y,z] | null; animationDrivenParts: Record<动画名, 部件名[]> } | null`；列表接口（`GET /{id}/documents`，权限不变）已返回；卡片显示部件/材质/动画数，预览驱动动画取 `animationDrivenParts`，材质名不在概要内，由预览从 GLB 读取

> **注意**：旧数据或解析失败文档 `assetProfile` 为 null，前端需兜底；Hibernate JSON 反序列化 record（含 `double[]`）待 #13110 联调确认。

## #13109 资产概要（前端）

✅ 12-07 — developer-webui（未编译、未运行测试）

- `KnowledgeDocument` 增 `assetProfile: ModelAssetProfile | null`
- 卡片显示部件/材质/动画数，概要为 null 不显示
- 预览：播放动画列驱动部件并在部件列表标"驱动"；选中部件列驱动动画
- 决策：概要名与部件 key 或节点名任一相等即匹配
- 三处测试夹具补 `assetProfile: null`；新增卡片字段单测按用户要求未添加

> **注意**：后端按清洗名、忽略大小写判重名追加 `#下标`，前端按原名、区分大小写追加；含特殊字符或大小写重名的节点可能匹配不上，#13110 用 RobotExpressive 核对。